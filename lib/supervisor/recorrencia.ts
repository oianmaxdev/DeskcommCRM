/**
 * Agenda do diagnóstico recorrente do Supervisor Comercial.
 *
 * Três regras, cada uma com um defeito real por trás:
 *
 * 1. **Só relatório com conteúdo ocupa a janela.** Na demo, a primeira rodada
 *    depois de ligar o Supervisor gravava um diagnóstico `insufficient` (ainda
 *    não havia leitura nenhuma) e ele bloqueava o próximo automático por sete
 *    dias. Agora a janela é medida a partir do último `done` com atendimentos.
 * 2. **Não gera sem leitura elegível, e não repete tentativa vazia.** Sem
 *    leitura no período, não há o que diagnosticar. E se uma tentativa já saiu
 *    vazia, a próxima só acontece quando houver leitura NOVA depois dela — senão
 *    o scheduler (a cada 5 minutos) gravaria uma linha vazia por batida.
 * 3. **Uma geração por organização de cada vez.** O relatório só é gravado no
 *    fim, depois das chamadas ao modelo (mais de um minuto). Duas batidas que se
 *    sobrepõem veriam as duas "nenhum relatório ainda" e gerariam em dobro, com
 *    custo de IA em dobro. `comTravaDoDiagnostico` serializa por organização com
 *    um advisory lock de sessão, que o Postgres solta sozinho se o processo cair.
 *
 * A geração manual (botão na tela) não passa por aqui e segue livre.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";

import type { SupervisorConfig } from "./config";
import { recorrenteVencido } from "./diagnostico";

type Periodo = { de: Date; ate: Date };

export async function periodoDoProximoDiagnostico(
  admin: SupabaseClient,
  orgId: string,
  frequencia: SupervisorConfig["relatorio_recorrente"],
  agora: Date,
): Promise<Periodo | null> {
  if (frequencia === "desligado") return null;

  // Erro de consulta NUNCA vira "não há relatório": lança, e o cron registra.
  const { data: ultimo, error } = await admin
    .from("supervisor_reports")
    .select("created_at")
    .eq("organization_id", orgId)
    .eq("recurring", true)
    .eq("status", "done")
    .gt("conversations_analyzed", 0)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`supervisor_reports: ${error.message}`);
  const periodo = recorrenteVencido(frequencia, (ultimo as { created_at: string } | null)?.created_at ?? null, agora);
  if (!periodo) return null;

  // Mesma seleção temporal do diagnóstico (lib/supervisor/diagnostico.ts, passo 1).
  const { data: leitura, error: leituraError } = await admin
    .from("supervisor_runs")
    .select("created_at")
    .eq("organization_id", orgId)
    .in("status", ["analyzed", "ambiguous"])
    .gte("last_message_at", periodo.de.toISOString())
    .lt("last_message_at", periodo.ate.toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (leituraError) throw new Error(`supervisor_runs: ${leituraError.message}`);
  if (!leitura) return null;

  // Tentativa vazia desta janela: só tenta de novo com leitura posterior a ela.
  const { data: vazia, error: vaziaError } = await admin
    .from("supervisor_reports")
    .select("created_at")
    .eq("organization_id", orgId)
    .eq("recurring", true)
    .eq("status", "insufficient")
    .gte("created_at", periodo.de.toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (vaziaError) throw new Error(`supervisor_reports: ${vaziaError.message}`);
  const ultimaVazia = (vazia as { created_at: string } | null)?.created_at ?? null;
  const leituraMaisNova = (leitura as { created_at: string }).created_at;
  if (ultimaVazia && new Date(leituraMaisNova).getTime() <= new Date(ultimaVazia).getTime()) return null;

  return periodo;
}

const CHAVE_DA_TRAVA = "supervisor:diagnostico-recorrente:";

/**
 * Executa `fn` só se nenhuma outra geração recorrente desta organização estiver
 * em andamento. Devolve `null` (sem executar) quando a trava já está tomada.
 */
export async function comTravaDoDiagnostico<T>(pool: Pick<pg.Pool, "connect">, orgId: string, fn: () => Promise<T>): Promise<T | null> {
  const chave = CHAVE_DA_TRAVA + orgId;
  const cliente = await pool.connect();
  try {
    const { rows } = await cliente.query<{ ok: boolean }>("select pg_try_advisory_lock(hashtextextended($1, 0)) as ok", [chave]);
    if (!rows[0]?.ok) return null;
    try {
      return await fn();
    } finally {
      await cliente.query("select pg_advisory_unlock(hashtextextended($1, 0))", [chave]);
    }
  } finally {
    cliente.release();
  }
}
