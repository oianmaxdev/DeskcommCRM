/**
 * Funcionalidades por cliente e situação comercial do portal da agência
 * (lib/distro/funcionalidades.ts, lib/distro/situacao-comercial.ts).
 *
 * Mede o que a política alcança: toda rota de API que existe no disco sob o
 * caminho de uma funcionalidade cai no portão, o portão está no `requireRole`,
 * e os três automáticos (campanhas, Supervisor, conversões) consultam a política.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.DISTRO_COMPORTAMENTO_OFICIAL;
});

import { FUNCIONALIDADES_POR_CLIENTE, funcionalidadeDaApi, funcionalidadeDaPagina, funcionalidadesLigadas, marcasForaDoPlano, portaForaDoPlano } from "@/lib/distro/funcionalidades";
import { situacaoComercial, situacaoDoAcesso } from "@/lib/distro/situacao-comercial";
import { rotaRetirada } from "@/lib/distro/recursos-retirados";

const RAIZ = join(__dirname, "../..");
const ler = (p: string) => readFileSync(join(RAIZ, p), "utf8");

function rotas(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) saida.push(...rotas(p));
    else if (nome === "route.ts" || nome === "page.tsx") saida.push("/" + relative(join(RAIZ, "app"), p).split("/").slice(0, -1).map((s) => (s.startsWith("[") ? "x" : s)).join("/"));
  }
  return saida;
}
const TODAS = rotas(join(RAIZ, "app"));

describe("funcionalidades por cliente", () => {
  it("todo caminho declarado existe no disco e nenhum colide com recurso retirado", () => {
    for (const f of FUNCIONALIDADES_POR_CLIENTE) {
      for (const p of [...f.apis, ...f.paginas]) {
        expect(TODAS.some((u) => u === p || u.startsWith(p + "/")), `${f.id}: ${p}`).toBe(true);
        expect(rotaRetirada(p), p).toBeNull();
      }
    }
  });

  it("toda rota de API sob o caminho de uma funcionalidade cai no portão", () => {
    const sob = TODAS.filter((u) => u.startsWith("/api/") && FUNCIONALIDADES_POR_CLIENTE.some((f) => f.apis.some((p) => u === p || u.startsWith(p + "/"))));
    expect(sob.length).toBeGreaterThan(10);
    expect(sob.filter((u) => !funcionalidadeDaApi(u))).toEqual([]);
  });

  it("o que é base do produto não depende de funcionalidade", () => {
    for (const fica of ["/api/v1/conversations", "/api/v1/conversation-tags", "/api/v1/tasks", "/api/v1/leads", "/api/v1/cron/supervisor-comercial", "/api/v1/agencia/clientes", "/api/v1/cron/campaign-worker"]) {
      expect(funcionalidadeDaApi(fica), fica).toBeNull();
    }
    expect(funcionalidadeDaApi("/api/v1/supervisor/reports/x/pdf")?.id).toBe("supervisor");
    expect(funcionalidadeDaPagina("/app/campaigns/novo")?.id).toBe("disparos");
  });

  it("ausência de linha é ligado: cliente existente não perde nada", () => {
    expect(funcionalidadesLigadas(new Set())).toEqual(["disparos", "supervisor", "meta"]);
    expect(funcionalidadesLigadas(new Set(["pipemax_meta"]))).toEqual(["disparos", "supervisor"]);
  });

  it("o portão mora no requireRole e os automáticos consultam a política", () => {
    const rr = ler("lib/auth/require-role.ts");
    expect(rr).toContain("funcionalidadeForaDoPlano(org.orgId");
    // depois do bloqueio de org parada e ANTES do atalho de platform admin
    expect(rr.indexOf("funcionalidadeForaDoPlano(org.orgId")).toBeGreaterThan(rr.indexOf("orgSuspensa(user, requestId)"));
    expect(rr.indexOf("funcionalidadeForaDoPlano(org.orgId")).toBeLessThan(rr.indexOf("user.platform_admin_scope === \"full\""));
    expect(ler("proxy.ts")).toContain('request.headers.set("x-pathname"');
    expect(ler("lib/campanhas/rodada.ts")).toContain('orgsSemFuncionalidade(admin, "disparos")');
    expect(ler("app/api/v1/cron/supervisor-comercial/route.ts")).toContain('orgsSemFuncionalidade(admin, "supervisor")');
    expect(ler("lib/conversoes/envio.handler.ts")).toContain('ligadas.includes("meta")');
  });
});

describe("porta fora do plano: menu e acesso direto", () => {
  it("a marca só nasce de funcionalidade desligada, e leitura que falhou não esconde nada", () => {
    expect(marcasForaDoPlano(new Set(["pipemax_disparos"]))).toEqual(["fora_do_plano:disparos"]);
    expect(marcasForaDoPlano(new Set())).toEqual([]);
    expect(marcasForaDoPlano(null)).toEqual([]);
    expect(portaForaDoPlano("/app/campaigns", ["telefonia", "fora_do_plano:disparos"])).toBe(true);
    expect(portaForaDoPlano("/app/campaigns/novo", ["fora_do_plano:disparos"])).toBe(true);
    expect(portaForaDoPlano("/app/campaigns", ["telefonia"])).toBe(false);
    expect(portaForaDoPlano("/app/inbox", ["fora_do_plano:disparos"])).toBe(false);
    expect(portaForaDoPlano("/app/campaigns", undefined)).toBe(false);
  });

  it("menu, hub, ⌘K e barra do celular (todos via permitidos) perdem Campanhas só no cliente sem Disparos", async () => {
    const { permitidos } = await import("@/lib/navigation/interface");
    const { hubSections, searchable } = await import("@/lib/navigation/registry");
    const hrefs = (c: readonly string[]) => permitidos(false, "admin", undefined, c as never).map((d) => d.href as string);
    expect(hrefs([])).toContain("/app/campaigns");
    expect(hrefs(["fora_do_plano:disparos"])).not.toContain("/app/campaigns");
    expect(hrefs(["fora_do_plano:disparos"])).toEqual(expect.arrayContaining(["/app/inbox", "/app/kanban", "/app/tasks"]));
    const doHub = (c: readonly string[]) => hubSections("crm", false, "admin", undefined, undefined, c as never).flatMap((s) => s.items.map((i) => i.href as string));
    expect(doHub([])).toContain("/app/campaigns");
    expect(doHub(["fora_do_plano:disparos"])).not.toContain("/app/campaigns");
    expect(searchable(false, "admin", undefined, undefined, ["fora_do_plano:disparos"] as never).map((d) => d.href)).not.toContain("/app/campaigns");
  }, 60_000); // montar o registro de navegação inteiro passa de 15s sob carga

  it("o layout de /app gera as marcas e toda tela de funcionalidade troca a tela pelo aviso", () => {
    const app = ler("app/app/layout.tsx");
    expect(app).toContain("modulosDesligadosDoCliente(admin, activeOrg.orgId)");
    expect(app).toContain("marcasForaDoPlano(foraDoPlano)");
    expect(ler("lib/navigation/interface.ts")).toContain("!portaForaDoPlano(d.href, capacidades)");
    // o hub do CRM lê capacidades por conta própria, sem passar pelo layout
    expect(ler("app/app/crm/page.tsx")).toContain("marcasForaDoPlano(");
    // toda tela de funcionalidade tem o portão no layout, com a funcionalidade certa
    for (const f of FUNCIONALIDADES_POR_CLIENTE) {
      for (const pagina of f.paginas) {
        const layout = ler(`app${pagina}/layout.tsx`);
        expect(layout, pagina).toContain(`<PortaoDoPlano funcionalidade="${f.id}">`);
      }
    }
    const portao = ler("components/distro/PortaoDoPlano.tsx");
    expect(portao).toContain("desligados?.has(modulo)");
    expect(portao).toContain("<ForaDoPlano funcionalidade={funcionalidade} />");
  });
});

describe("situação comercial ≠ acesso", () => {
  const agora = new Date("2026-12-22T12:00:00Z");
  it("teste expirado é derivado da data; sem assinatura é sem plano", () => {
    expect(situacaoComercial(null, agora)).toBe("sem_plano");
    expect(situacaoComercial({ estado: "trial", trial_ate: "2026-12-30T00:00:00Z" }, agora)).toBe("em_teste");
    expect(situacaoComercial({ estado: "trial", trial_ate: "2026-12-01T00:00:00Z" }, agora)).toBe("teste_expirado");
    expect(situacaoComercial({ estado: "ativa", trial_ate: null }, agora)).toBe("ativa");
    expect(situacaoComercial({ estado: "em_atraso", trial_ate: null }, agora)).toBe("em_atraso");
  });
  it("suspenso nunca vira 'expirado' — são eixos diferentes", () => {
    expect(situacaoDoAcesso("suspended")).toBe("suspenso");
    expect(situacaoDoAcesso("active")).toBe("liberado");
    expect(situacaoDoAcesso("redacted")).toBe("indisponivel");
  });
});

describe("leitura da política no banco (sem o falso global do setup)", () => {
  it("desligado vira recusa; falha de leitura devolve null (cada ponto decide)", async () => {
    vi.resetModules();
    vi.doUnmock("@/lib/distro/funcionalidades-do-cliente");
    const real = await import("@/lib/distro/funcionalidades-do-cliente");
    const linhas = [{ modulo: "pipemax_meta", organization_id: "o1" }];
    const cadeia = (resultado: { data: unknown; error: unknown }) => {
      const c: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in"]) c[m] = () => c;
      c.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok);
      return c;
    };
    const dbOk = { from: () => cadeia({ data: linhas, error: null }) } as never;
    const dbErro = { from: () => cadeia({ data: null, error: { message: "x" } }) } as never;
    expect(await real.funcionalidadesDoCliente(dbOk, "o1")).toEqual(["disparos", "supervisor"]);
    expect(await real.clienteTemFuncionalidade(dbOk, "o1", "meta")).toBe(false);
    expect(await real.funcionalidadesDoCliente(dbErro, "o1")).toBeNull();
    expect(await real.clienteTemFuncionalidade(dbErro, "o1", "disparos")).toBe(false); // automático fecha
    expect([...((await real.orgsSemFuncionalidade(dbOk, "meta")) ?? [])]).toEqual(["o1"]);
    expect(await real.orgsSemFuncionalidade(dbErro, "meta")).toBeNull();
  });
});

describe("identidade visual única da instalação", () => {
  it("a marca da organização não vale; a da instalação sim", async () => {
    const { resolverMarcaDaOrganizacao } = await import("@/lib/branding/organizacao");
    const linha = { app_name: "PipeMax", accent_hex: "#f97316", logo_path: null } as never;
    const m = resolverMarcaDaOrganizacao({ branding: { app_name: "Loja do Cliente", accent_hex: "#123456" } }, linha, {} as never);
    expect(m.name).toBe("PipeMax");
    expect(ler("app/actions/settings/updateMarcaDaOrganizacao.ts")).toContain("if (identidadeFixaDaInstalacao()) return");
  });
});
