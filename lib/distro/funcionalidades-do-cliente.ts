/**
 * Leitura das funcionalidades de um cliente (`lib/distro/funcionalidades.ts`).
 *
 * Falha de leitura FECHA para os automáticos (não dispara campanha, não envia
 * evento à Meta, não roda o Supervisor sem saber se pode) e ABRE para a tela
 * — um 503 do banco não pode virar "seu plano não inclui isto" para quem está
 * atendendo. Por isso a função devolve `null` quando não leu, e cada ponto de
 * cobrança decide.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";

import { FUNCIONALIDADES_POR_CLIENTE, MODULOS_DAS_FUNCIONALIDADES, funcionalidadesLigadas, type IdDaFuncionalidade } from "./funcionalidades";

export async function modulosDesligadosDoCliente(db: SupabaseClient, orgId: string): Promise<Set<string> | null> {
  const { data, error } = await db
    .from("organization_modules")
    .select("modulo")
    .eq("organization_id", orgId)
    .eq("estado", "desligado")
    .in("modulo", MODULOS_DAS_FUNCIONALIDADES as string[]);
  if (error) {
    logger.warn("[distro.funcionalidades] leitura recusada", { organization_id: orgId, error: error.message });
    return null;
  }
  return new Set(((data ?? []) as Array<{ modulo: string }>).map((r) => r.modulo));
}

export async function funcionalidadesDoCliente(db: SupabaseClient, orgId: string): Promise<IdDaFuncionalidade[] | null> {
  const desligados = await modulosDesligadosDoCliente(db, orgId);
  return desligados ? funcionalidadesLigadas(desligados) : null;
}

/** Para os automáticos: só `true` quando LEU e está ligada. */
export async function clienteTemFuncionalidade(db: SupabaseClient, orgId: string, id: IdDaFuncionalidade): Promise<boolean> {
  const ligadas = await funcionalidadesDoCliente(db, orgId);
  return ligadas !== null && ligadas.includes(id);
}

/** Para varreduras globais (crons): as organizações com a funcionalidade DESLIGADA. `null` = não leu. */
export async function orgsSemFuncionalidade(db: SupabaseClient, id: IdDaFuncionalidade): Promise<Set<string> | null> {
  const f = FUNCIONALIDADES_POR_CLIENTE.find((x) => x.id === id)!;
  const { data, error } = await db.from("organization_modules").select("organization_id").eq("modulo", f.modulo).eq("estado", "desligado");
  if (error) {
    logger.warn("[distro.funcionalidades] varredura recusada", { funcionalidade: id, error: error.message });
    return null;
  }
  return new Set(((data ?? []) as Array<{ organization_id: string }>).map((r) => r.organization_id));
}
