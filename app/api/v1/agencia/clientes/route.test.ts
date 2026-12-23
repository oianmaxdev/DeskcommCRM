import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ guard: vi.fn(), admin: vi.fn(), modulo: vi.fn() }));
vi.mock("@/lib/agencias/require-agencia", () => ({ requireAgencia: mocks.guard }));
vi.mock("@/lib/agencias/modulo", () => ({ seAgenciasDesligado: mocks.modulo }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
import { GET } from "./route";
function consulta(resultado: unknown) {
  const q: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const nome of ["select", "eq", "order", "range", "ilike", "in", "not", "or", "lte"]) q[nome] = vi.fn(() => q);
  q.single = vi.fn(async () => resultado);
  q.then = vi.fn((resolve: (r: unknown) => unknown) => Promise.resolve(resultado).then(resolve));
  return q;
}
let clientes: ReturnType<typeof consulta>;
let vinculos: ReturnType<typeof consulta>;
let configuracao: ReturnType<typeof consulta>;
let assinaturas: ReturnType<typeof consulta>;
let carteira: ReturnType<typeof consulta>;
beforeEach(() => {
  vi.clearAllMocks();
  clientes = consulta({ data: [{ id: "cliente", display_name: "Bella Moda", slug: "bella", status: "active", agencia_clientes: { agencia_id: "agencia" } }], count: 31, error: null });
  vinculos = consulta({ count: 35, error: null });
  configuracao = consulta({ data: { limite_clientes: 50 }, error: null });
  assinaturas = consulta({ data: [{ organization_id: "cliente", plano_id: "p1", estado: "trial", trial_ate: "2000-01-01T00:00:00Z", cobranca_planos: { nome: "Plano X" } }], error: null });
  carteira = consulta({ data: [{ organization_id: "cliente" }], error: null });
  mocks.admin.mockReturnValue({
    from: vi.fn((t: string) => (t === "cobranca_assinaturas" ? assinaturas : t === "agencia_clientes" ? carteira : clientes)),
  });
  mocks.guard.mockResolvedValue({ ok: true, org: { orgId: "agencia" }, db: { from: (t: string) => t === "agencia_clientes" ? vinculos : configuracao } });
  mocks.modulo.mockResolvedValue(null);
});
describe("carteira do portal de parceiros", () => {
  it("busca e pagina no banco mantendo o vínculo com a agência autorizada", async () => {
    const resposta = await GET(new NextRequest("http://localhost/api/v1/agencia/clientes?pagina=2&busca=Bella&status=active"));
    expect(resposta.status).toBe(200);
    expect(clientes.eq).toHaveBeenCalledWith("agencia_clientes.agencia_id", "agencia");
    expect(clientes.eq).toHaveBeenCalledWith("status", "active");
    expect(clientes.ilike).toHaveBeenCalledWith("display_name", "%Bella%");
    expect(clientes.range).toHaveBeenCalledWith(30, 59);
    const { data } = await resposta.json();
    expect(data.utilizadas).toBe(35);
    expect(data.total_filtrado).toBe(31);
    expect(data.tem_mais).toBe(false);
    expect(data.clientes[0]).not.toHaveProperty("agencia_clientes");
    // Situação comercial vem da assinatura e é separada do acesso.
    expect(data.clientes[0]).toMatchObject({ acesso: "liberado", comercial: "teste_expirado", plano: { id: "p1", nome: "Plano X" } });
    expect(assinaturas.in).toHaveBeenCalledWith("organization_id", ["cliente"]);
  });
  it("filtro comercial restringe à carteira da agência antes de filtrar a lista", async () => {
    const r = await GET(new NextRequest("http://localhost/api/v1/agencia/clientes?comercial=teste_expirado"));
    expect(r.status).toBe(200);
    expect(carteira.eq).toHaveBeenCalledWith("agencia_id", "agencia");
    expect(assinaturas.eq).toHaveBeenCalledWith("estado", "trial");
    expect(assinaturas.lte).toHaveBeenCalled();
    expect(clientes.in).toHaveBeenCalledWith("id", expect.arrayContaining(["cliente"]));
  });
  it("recusa situação comercial desconhecida", async () => {
    expect((await GET(new NextRequest("http://localhost/api/v1/agencia/clientes?comercial=vip"))).status).toBe(422);
  });
  it("trata os caracteres de padrão como texto literal", async () => {
    await GET(new NextRequest("http://localhost/api/v1/agencia/clientes?busca=50%25_loja"));
    expect(clientes.ilike).toHaveBeenCalledWith("display_name", "%50\\%\\_loja%");
  });
  it("recusa estado inválido e não consulta clientes", async () => {
    expect((await GET(new NextRequest("http://localhost/api/v1/agencia/clientes?status=trial"))).status).toBe(422);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it("sem autorização não carrega clientes", async () => {
    mocks.guard.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await GET(new NextRequest("http://localhost/api/v1/agencia/clientes"))).status).toBe(403);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it("falha de leitura não é mostrada como carteira vazia", async () => {
    mocks.admin.mockReturnValue({ from: () => consulta({ data: null, error: { message: "offline" } }) });
    expect((await GET(new NextRequest("http://localhost/api/v1/agencia/clientes"))).status).toBe(503);
  });
});
