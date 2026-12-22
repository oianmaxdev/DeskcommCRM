/**
 * GET/PUT /api/v1/agencia/clientes/[id]/funcionalidades
 *
 * A agência escolhe as funcionalidades de cada cliente (lib/distro/funcionalidades.ts).
 * Escopo: o vínculo direto agência → cliente (`agencia_clientes`), conferido
 * aqui depois do `requireAgencia`. A escrita usa o cliente admin porque a
 * linha pertence à organização CLIENTE, onde quem opera a agência não é membro;
 * o `organization_id` vem do caminho e só é usado depois de o vínculo provar
 * que a agência responde por ele. Toda mudança é auditada na organização cliente.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { seAgenciasDesligado } from "@/lib/agencias/modulo";
import { requireAgencia } from "@/lib/agencias/require-agencia";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { FUNCIONALIDADES_POR_CLIENTE, type IdDaFuncionalidade } from "@/lib/distro/funcionalidades";
import { funcionalidadesDoCliente } from "@/lib/distro/funcionalidades-do-cliente";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

const IDS = FUNCIONALIDADES_POR_CLIENTE.map((f) => f.id) as [IdDaFuncionalidade, ...IdDaFuncionalidade[]];
const corpoSchema = z.object({ ligadas: z.array(z.enum(IDS)).max(IDS.length) }).strict();

async function autorizar(req: NextRequest, params: Promise<{ id: string }>, requestId: string) {
  const desligado = await seAgenciasDesligado(requestId);
  if (desligado) return { ok: false as const, response: desligado };
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return { ok: false as const, response: fail("validation_error", "Organização inválida.", 422, { requestId }) };
  const auth = await requireAgencia(requestId);
  if (!auth.ok) return auth;
  const { data: vinculo, error } = await auth.db
    .from("agencia_clientes")
    .select("organization_id")
    .eq("agencia_id", auth.org.orgId)
    .eq("organization_id", id.data)
    .maybeSingle();
  if (error) return { ok: false as const, response: fail("upstream_unavailable", "Não foi possível confirmar o vínculo.", 503, { requestId }) };
  if (!vinculo) return { ok: false as const, response: fail("not_found", "Cliente não encontrado nesta agência.", 404, { requestId }) };
  return { ...auth, clienteId: id.data };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = randomUUID();
  const a = await autorizar(req, params, requestId);
  if (!a.ok) return a.response;
  const ligadas = await funcionalidadesDoCliente(createAdminClient(), a.clienteId);
  if (!ligadas) return fail("upstream_unavailable", "Não foi possível ler as funcionalidades.", 503, { requestId });
  return ok(
    { funcionalidades: FUNCIONALIDADES_POR_CLIENTE.map((f) => ({ id: f.id, nome: f.nome, descricao: f.descricao, ligada: ligadas.includes(f.id) })) },
    { requestId },
  );
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = randomUUID();
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const a = await autorizar(req, params, requestId);
  if (!a.ok) return a.response;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_error", "Funcionalidades inválidas.", 422, { requestId });

  const admin = createAdminClient();
  const antes = await funcionalidadesDoCliente(admin, a.clienteId);
  if (!antes) return fail("upstream_unavailable", "Não foi possível ler as funcionalidades.", 503, { requestId });
  const linhas = FUNCIONALIDADES_POR_CLIENTE.map((f) => ({
    organization_id: a.clienteId,
    modulo: f.modulo,
    estado: corpo.data.ligadas.includes(f.id) ? "ligado" : "desligado",
  }));
  const { error } = await admin.from("organization_modules").upsert(linhas, { onConflict: "organization_id,modulo" });
  if (error) return fail("upstream_unavailable", "Não foi possível salvar as funcionalidades.", 503, { requestId });

  const depois = FUNCIONALIDADES_POR_CLIENTE.filter((f) => corpo.data.ligadas.includes(f.id)).map((f) => f.id);
  if (antes.join() !== depois.join()) {
    await audit({
      action: "agency.client_features_changed",
      actorUserId: a.user.id,
      organizationId: a.clienteId,
      resourceType: "organization",
      resourceId: a.clienteId,
      requestId,
      metadata: { agency_id: a.org.orgId, antes, depois },
    });
  }
  return ok({ ligadas: depois }, { requestId });
}
