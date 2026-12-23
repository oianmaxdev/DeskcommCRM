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
import { situacaoComercial, situacaoDoAcesso } from "@/lib/distro/situacao-comercial";

const querySchema = z
  .object({
    pagina: z.coerce.number().int().min(1).max(10000).default(1),
    busca: z.string().trim().max(120).default(""),
    status: z.enum(["active", "suspended", "redacted"]).optional(),
    // Situação COMERCIAL (lib/distro/situacao-comercial.ts), separada do acesso.
    comercial: z.enum(["em_teste", "teste_expirado", "ativa", "em_atraso", "cancelada", "sem_plano"]).optional(),
  })
  .strict();

type Assinatura = { organization_id: string; plano_id: string; estado: string; trial_ate: string | null; cobranca_planos: { nome: string } | null };

/** Só as organizações da carteira (vínculo direto). */
async function idsDaCarteira(agenciaId: string): Promise<string[] | null> {
  const { data, error } = await createAdminClient().from("agencia_clientes").select("organization_id").eq("agencia_id", agenciaId);
  if (error) return null;
  return ((data ?? []) as Array<{ organization_id: string }>).map((r) => r.organization_id);
}

async function idsComAssinatura(carteira: string[]): Promise<string[] | null> {
  const { data, error } = await createAdminClient().from("cobranca_assinaturas").select("organization_id").in("organization_id", carteira);
  if (error) return null;
  return ((data ?? []) as Array<{ organization_id: string }>).map((r) => r.organization_id);
}

const NENHUM = "00000000-0000-0000-0000-000000000000";

async function assinaturasDe(ids: string[]): Promise<Map<string, Assinatura> | null> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient()
    .from("cobranca_assinaturas")
    .select("organization_id, plano_id, estado, trial_ate, cobranca_planos!cobranca_assinaturas_plano_id_fkey(nome)")
    .in("organization_id", ids);
  if (error) return null;
  return new Map(((data ?? []) as unknown as Assinatura[]).map((a) => [a.organization_id, a]));
}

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
  // Filtro comercial no banco, para a busca e a paginação alcançarem a carteira
  // toda. "Teste expirado" e "em teste" dividem o estado `trial` pela data.
  const agora = new Date();
  const c = input.data.comercial;
  if (c) {
    const indisponivel = () => fail("upstream_unavailable", "Não foi possível carregar os clientes.", 503, { requestId });
    const carteira = await idsDaCarteira(auth.org.orgId);
    if (!carteira) return indisponivel();
    if (c === "sem_plano") {
      const com = await idsComAssinatura(carteira);
      if (!com) return indisponivel();
      consulta = consulta.in("id", carteira.filter((id) => !com.includes(id)).concat(NENHUM));
    } else {
      let a = createAdminClient().from("cobranca_assinaturas").select("organization_id");
      if (c === "em_teste") a = a.eq("estado", "trial").or(`trial_ate.is.null,trial_ate.gt.${agora.toISOString()}`);
      else if (c === "teste_expirado") a = a.eq("estado", "trial").lte("trial_ate", agora.toISOString());
      else a = a.eq("estado", c);
      const { data: ids, error: e } = await a.in("organization_id", carteira);
      if (e) return indisponivel();
      consulta = consulta.in("id", ((ids ?? []) as Array<{ organization_id: string }>).map((r) => r.organization_id).concat(NENHUM));
    }
  }
  const [clientes, vinculos, configuracao] = await Promise.all([
    consulta,
    auth.db.from("agencia_clientes").select("organization_id", { count: "exact", head: true }).eq("agencia_id", auth.org.orgId),
    auth.db.from("agencia_configuracoes").select("limite_clientes").eq("organization_id", auth.org.orgId).single(),
  ]);
  if (clientes.error || vinculos.error || configuracao.error)
    return fail("upstream_unavailable", "Não foi possível carregar os clientes.", 503, { requestId });
  const assinaturas = await assinaturasDe((clientes.data ?? []).map((o) => o.id));
  if (!assinaturas) return fail("upstream_unavailable", "Não foi possível carregar os clientes.", 503, { requestId });
  return ok({
    clientes: (clientes.data ?? []).map(({ id, display_name, slug, status }) => {
      const a = assinaturas.get(id) ?? null;
      return {
        id,
        display_name,
        slug,
        status,
        acesso: situacaoDoAcesso(status),
        comercial: situacaoComercial(a, agora),
        plano: a?.cobranca_planos ? { id: a.plano_id, nome: a.cobranca_planos.nome } : null,
        trial_ate: a?.trial_ate ?? null,
      };
    }),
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
