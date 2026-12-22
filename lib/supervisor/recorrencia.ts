import type { SupabaseClient } from "@supabase/supabase-js";

import type { SupervisorConfig } from "./config";
import { recorrenteVencido } from "./diagnostico";

/** Só um diagnóstico com atendimentos analisados ocupa a janela recorrente. */
export async function periodoDoProximoDiagnostico(
  admin: SupabaseClient,
  orgId: string,
  frequencia: SupervisorConfig["relatorio_recorrente"],
  agora: Date,
): Promise<{ de: Date; ate: Date } | null> {
  if (frequencia === "desligado") return null;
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
  const periodo = recorrenteVencido(frequencia, ultimo?.created_at ?? null, agora);
  if (!periodo) return null;

  // Mesma seleção temporal do diagnóstico. Não grava um relatório vazio a cada
  // batida do scheduler enquanto a primeira leitura ainda não terminou.
  const { data: leitura, error: leituraError } = await admin
    .from("supervisor_runs")
    .select("id")
    .eq("organization_id", orgId)
    .in("status", ["analyzed", "ambiguous"])
    .gte("last_message_at", periodo.de.toISOString())
    .lt("last_message_at", periodo.ate.toISOString())
    .limit(1)
    .maybeSingle();
  if (leituraError) throw new Error(`supervisor_runs: ${leituraError.message}`);
  return leitura ? periodo : null;
}
