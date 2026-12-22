import { criarClienteAgenciaSchema } from "@/lib/agencias/schema";
import { seAgenciasDesligado } from "@/lib/agencias/modulo";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { audit } from "@/lib/audit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { type NextRequest } from "next/server";
import { requireAgencia } from "@/lib/agencias/require-agencia";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail } from "@/lib/api/wrappers";

const querySchema = z
  .object({
    pagina: z.coerce.number().int().min(1).max(10000).default(1),
    busca: z.string().trim().max(120).default(""),
    status: z.enum(["active", "suspended", "redacted"]).optional(),
  })
  .strict();
export async function GET(req: NextRequest) {
  const requestId = randomUUID();
  const desligado = await seAgenciasDesligado(requestId);
  if (desligado) return desligado;
  const input = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!input.success) return fail("validation_error", "Página inválida.", 422, { requestId });
  const auth = await requireAgencia(requestId);
  if (!auth.ok) return auth.response;
  const inicio = (input.data.pagina - 1) * 30;
  // A relação direta da agência é o escopo autorizado, confirmado pelo guard.
  // O filtro fica no banco: busca e paginação alcançam toda a carteira.
  let consulta = createAdminClient()
    .from("organizations")
    .select("id, display_name, slug, status, agencia_clientes!inner(agencia_id)", { count: "exact" })
    .eq("agencia_clientes.agencia_id", auth.org.orgId)
    .order("display_name")
    .order("id")
    .range(inicio, inicio + 29);
  if (input.data.busca) consulta = consulta.ilike("display_name", `%${input.data.busca.replace(/[\\%_]/g, "\\$&")}%`);
  if (input.data.status) consulta = consulta.eq("status", input.data.status);
  const [clientes, vinculos, configuracao] = await Promise.all([
    consulta,
    auth.db.from("agencia_clientes").select("organization_id", { count: "exact", head: true }).eq("agencia_id", auth.org.orgId),
    auth.db.from("agencia_configuracoes").select("limite_clientes").eq("organization_id", auth.org.orgId).single(),
  ]);
  if (clientes.error || vinculos.error || configuracao.error)
    return fail("upstream_unavailable", "Não foi possível carregar os clientes.", 503, { requestId });
  return ok({
    clientes: (clientes.data ?? []).map(({ id, display_name, slug, status }) => ({ id, display_name, slug, status })),
    utilizadas: vinculos.count ?? 0,
    limite_clientes: configuracao.data.limite_clientes,
    total_filtrado: clientes.count ?? 0,
    pagina: input.data.pagina,
    tem_mais: (clientes.count ?? 0) > inicio + 30,
  }, { requestId });
}

export async function POST(req: NextRequest) {
  const requestId = randomUUID();
  const desligado = await seAgenciasDesligado(requestId);
  if (desligado) return desligado;
  const input = criarClienteAgenciaSchema.safeParse(await req.json().catch(() => null));
  const key = z.string().uuid().safeParse(req.headers.get("Idempotency-Key"));
  if (!input.success || !key.success)
    return fail(
      "validation_error",
      "Informe nome, identificador e chave de criação válidos.",
      422,
      { requestId },
    );
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const auth = await requireAgencia(requestId);
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.db.rpc("fn_agencia_criar_cliente", {
    p_agencia: auth.org.orgId,
    p_chave: key.data,
    p_nome: input.data.display_name,
    p_slug: input.data.slug,
  });
  if (error) {
    const message = error.message.includes("agencia_limite_atingido")
      ? "O limite de organizações clientes foi atingido."
      : error.message.includes("agencia_cobranca_exige_plataforma")
        ? "Com cobrança ativa, a criação exige uma política comercial definida pela plataforma."
        : "Não foi possível criar o cliente. Confira o identificador e sua autorização.";
    return fail("conflict", message, 409, { requestId });
  }
  if (data.created)
    await audit({
      action: "agency.client_created",
      actorUserId: auth.user.id,
      organizationId: data.id,
      resourceType: "organization",
      resourceId: data.id,
      requestId,
      metadata: { agency_id: auth.org.orgId },
    });
  return ok(data, { status: data.created ? 201 : 200, requestId });
}
