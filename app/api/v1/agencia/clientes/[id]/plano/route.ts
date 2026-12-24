/**
 * PUT /api/v1/agencia/clientes/[id]/plano — a agência escolhe o plano do cliente.
 *
 * Nenhuma regra de cobrança nasce aqui. As duas pontas são as do dono da
 * instalação (`app/api/v1/admin/tenants/[id]/assinatura/route.ts`):
 *  - cliente sem assinatura: nasce `trial` com os dias de teste DO PLANO;
 *  - cliente com assinatura: `trocarPlanoDaOrg` (lib/cobranca/troca.ts), com
 *    todas as recusas dela (pagamento pendente, intervalo, moeda, link aberto).
 * Preço, teste e limites são do plano, que só o dono da instalação cria.
 *
 * Escopo: vínculo direto agência → cliente, conferido depois do `requireAgencia`.
 * Com a cobrança desligada na instalação, 404 — não há plano a escolher.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { seAgenciasDesligado } from "@/lib/agencias/modulo";
import { requireAgencia } from "@/lib/agencias/require-agencia";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { lerPlano } from "@/lib/cobranca/dono";
import { trocarPlanoDaOrg } from "@/lib/cobranca/troca";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { createAdminClient } from "@/lib/supabase/admin";

const corpoSchema = z.strictObject({ plano_id: z.string().uuid() });
const DIA_MS = 86_400_000;

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = randomUUID();
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const desligado = await seAgenciasDesligado(requestId);
  if (desligado) return desligado;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return fail("validation_error", "Organização inválida.", 422, { requestId });
  const auth = await requireAgencia(requestId);
  if (!auth.ok) return auth.response;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_error", "Informe o plano.", 422, { requestId });

  const admin = createAdminClient();
  if (!(await moduloLigado(admin, "cobranca"))) return fail("not_found", "A cobrança de planos está desligada nesta instalação.", 404, { requestId });
  const { data: vinculo, error: vErr } = await auth.db
    .from("agencia_clientes").select("organization_id").eq("agencia_id", auth.org.orgId).eq("organization_id", id.data).maybeSingle();
  if (vErr) return fail("upstream_unavailable", "Não foi possível confirmar o vínculo.", 503, { requestId });
  if (!vinculo) return fail("not_found", "Cliente não encontrado nesta agência.", 404, { requestId });
  const clienteId = id.data;

  const plano = await lerPlano(admin, corpo.data.plano_id);
  if (plano === "erro") return fail("upstream_unavailable", "Não foi possível ler o plano.", 503, { requestId });
  if (!plano || plano.arquivado_em !== null) return fail("plano_invalido", "Plano não encontrado ou arquivado.", 422, { requestId });

  const { data: atual, error: aErr } = await admin.from("cobranca_assinaturas").select("plano_id").eq("organization_id", clienteId).maybeSingle();
  if (aErr) return fail("upstream_unavailable", "Não foi possível ler a assinatura.", 503, { requestId });

  const registrar = (metadata: Record<string, unknown>) =>
    audit({
      action: "agency.client_plan_changed",
      actorUserId: auth.user.id,
      organizationId: clienteId,
      resourceType: "cobranca_assinatura",
      resourceId: clienteId,
      requestId,
      metadata: { agency_id: auth.org.orgId, ...metadata },
    });

  if (!atual) {
    const { error } = await admin.from("cobranca_assinaturas").insert({
      organization_id: clienteId,
      plano_id: plano.id,
      estado: "trial",
      trial_ate: new Date(Date.now() + plano.trial_dias * DIA_MS).toISOString(),
    });
    if (error?.code === "23505") return fail("state_conflict", "O cliente acabou de receber um plano. Recarregue.", 409, { requestId });
    if (error) return fail("upstream_unavailable", "Não foi possível atribuir o plano.", 503, { requestId });
    await registrar({ de: null, para: plano.id, quando: "atribuido" });
    return ok({ plano_id: plano.id, quando: "atribuido" }, { status: 201, requestId });
  }

  const r = await trocarPlanoDaOrg(admin, clienteId, plano.id, { origem: "dono" });
  if (!r.ok) return fail(r.code as Parameters<typeof fail>[0], r.message, r.status, { requestId });
  if (r.changed) await registrar({ de: r.de, para: plano.id, quando: r.quando });
  return ok({ plano_id: r.planoId, plano_agendado_id: r.planoAgendadoId, quando: r.quando, vale_a_partir_de: r.valeAPartirDe }, { requestId });
}
