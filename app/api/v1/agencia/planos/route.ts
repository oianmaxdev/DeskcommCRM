/**
 * GET /api/v1/agencia/planos — os planos que a agência pode atribuir.
 *
 * Os planos são do dono da instalação (Administração › Cobrança): preço, teste
 * e limites vêm de lá, nunca daqui. A agência só os lê para escolher. Arquivado
 * não aparece. Com a cobrança desligada, lista vazia e `cobranca_ligada: false`
 * — a tela diz que não há plano em vez de oferecer um seletor vazio.
 */
import { randomUUID } from "node:crypto";

import { seAgenciasDesligado } from "@/lib/agencias/modulo";
import { requireAgencia } from "@/lib/agencias/require-agencia";
import { fail, ok } from "@/lib/api/wrappers";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const requestId = randomUUID();
  const desligado = await seAgenciasDesligado(requestId);
  if (desligado) return desligado;
  const auth = await requireAgencia(requestId);
  if (!auth.ok) return auth.response;
  const admin = createAdminClient();
  if (!(await moduloLigado(admin, "cobranca"))) return ok({ cobranca_ligada: false, planos: [] }, { requestId });
  const { data, error } = await admin
    .from("cobranca_planos")
    .select("id, nome, preco_cents, moeda, intervalo, trial_dias, max_assentos, max_canais")
    .is("arquivado_em", null)
    .order("preco_cents")
    .order("nome");
  if (error) return fail("upstream_unavailable", "Não foi possível carregar os planos.", 503, { requestId });
  return ok({ cobranca_ligada: true, planos: data ?? [] }, { requestId });
}
