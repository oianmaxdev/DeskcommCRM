/**
 * A retirada de Prospecção, Agenda, Telefonia, Propostas e Financeiro desta
 * distribuição (lib/distro/recursos-retirados.ts) não pode erodir quando uma
 * versão oficial entra pelo `distro-acompanhar-upstream`.
 *
 * Mede o que o gancho alcança, não a presença da palavra: varre o disco atrás de
 * toda rota que existe sob um prefixo retirado e pergunta ao bloqueio se ela cai;
 * pergunta ao registro do agente quais ferramentas ele monta; pergunta ao menu
 * quais portas ele abre.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

// O setup desliga a política para a suíte herdada; aqui ela é o assunto.
vi.hoisted(() => {
  delete process.env.DISTRO_COMPORTAMENTO_OFICIAL;
});

import { RECURSOS_RETIRADOS, ferramentaRetirada, hrefRetirado, moduloRetirado, rotaRetirada } from "@/lib/distro/recursos-retirados";

const RAIZ = join(__dirname, "../..");

function arquivosDeRota(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) saida.push(...arquivosDeRota(p));
    else if (nome === "route.ts" || nome === "page.tsx") saida.push(p);
  }
  return saida;
}

/** `app/app/agenda/[id]/page.tsx` → `/app/agenda/x`; grupos `(x)` somem. */
function urlDoArquivo(arquivo: string): string {
  const partes = relative(join(RAIZ, "app"), arquivo).split("/").slice(0, -1);
  const segs = partes.filter((p) => !/^\(.*\)$/.test(p)).map((p) => (p.startsWith("[") ? "x" : p));
  return "/" + segs.join("/");
}

const TODAS_AS_ROTAS = arquivosDeRota(join(RAIZ, "app")).map(urlDoArquivo);

describe("bloqueio por caminho (proxy)", () => {
  it("toda rota que existe sob um prefixo retirado cai no bloqueio — inclusive as que o oficial acrescentar", () => {
    const prefixos = RECURSOS_RETIRADOS.flatMap((r) => [...r.paginas, ...r.apis]);
    const sob = TODAS_AS_ROTAS.filter((u) => prefixos.some((p) => u === p || u.startsWith(p + "/")));
    expect(sob.length).toBeGreaterThan(60); // a medida mede: o disco tem as rotas
    expect(sob.filter((u) => !rotaRetirada(u))).toEqual([]);
  });

  it("todo prefixo declarado corresponde a algo no disco (lista sem fantasma)", () => {
    for (const r of RECURSOS_RETIRADOS) {
      for (const p of [...r.paginas, ...r.apis]) {
        expect(TODAS_AS_ROTAS.some((u) => u === p || u.startsWith(p + "/")), `${r.id}: ${p}`).toBe(true);
      }
    }
  });

  it("o que fica NÃO é bloqueado (nomes parecidos, coisas diferentes)", () => {
    for (const fica of [
      "/app/tasks",
      "/api/v1/tasks",
      "/app/ai/proposals",
      "/api/v1/leads/proposals",
      "/api/v1/leads/x/field-proposals/y",
      "/api/v1/mensagens-agendadas",
      "/api/v1/cron/mensagens-agendadas",
      "/api/v1/cron/contact-proposals-watcher",
      "/app/campaigns",
      "/app/kanban",
      "/app/inbox",
      "/app/metrics",
      "/app/settings/organizacoes",
      "/api/v1/agencia/clientes",
      "/api/v1/cron/supervisor-comercial",
      "/api/v1/supervisor/reports/x/pdf",
      "/app/agendamentos-futuros-que-nao-existem",
    ]) {
      expect(rotaRetirada(fica), fica).toBeNull();
    }
  });

  it("consulta, barra final e subcaminho não escapam", () => {
    expect(rotaRetirada("/app/agenda?contato=1")?.recurso.id).toBe("agenda");
    expect(rotaRetirada("/api/v1/proposals/")?.tipo).toBe("api");
    expect(rotaRetirada("/api/v1/cron/prospecting")?.recurso.id).toBe("prospeccao");
    expect(rotaRetirada("/app/settings/tenant/financeiro")?.tipo).toBe("pagina");
  });
});

describe("os ganchos estão nos pontos de estrangulamento", () => {
  const ler = (p: string) => readFileSync(join(RAIZ, p), "utf8");

  it("proxy decide antes de identidade e de rota pública", () => {
    const s = ler("proxy.ts");
    const gancho = s.indexOf("rotaRetirada(pathname)");
    expect(gancho).toBeGreaterThan(0);
    expect(gancho).toBeLessThan(s.indexOf("isPublicPath(pathname)"));
    expect(gancho).toBeLessThan(s.indexOf("validarIdentidade("));
  });

  it("menu, módulos, telefonia e lista de recursos opcionais passam pela política", () => {
    expect(ler("lib/navigation/interface.ts")).toContain("!hrefRetirado(d.href)");
    expect(ler("lib/instalacao/modulos.ts")).toContain("!moduloRetirado(m)");
    expect(ler("lib/telefonia/em-uso.ts")).toContain('recursoRetirado("telefonia")');
    expect(ler("lib/recursos-opcionais/catalogo.ts")).toContain("recursoOpcionalRetirado(r)");
  });
});

describe("o agente e as telas não recebem o que foi retirado", () => {
  it("nenhuma ferramenta retirada chega ao agente nem ao catálogo, e as que ficam continuam", async () => {
    const { allTools } = await import("@/lib/mcp/tools");
    const { TOOL_CATALOG, VALID_TOOL_IDS } = await import("@/lib/mcp/tools/catalog");
    const nomes = allTools.map((t) => t.name);
    expect(nomes.filter(ferramentaRetirada)).toEqual([]);
    expect(TOOL_CATALOG.map((t) => t.name).filter(ferramentaRetirada)).toEqual([]);
    // as declaradas existem de verdade (senão a lista mente)
    for (const r of RECURSOS_RETIRADOS) for (const f of r.ferramentas) expect(VALID_TOOL_IDS, f).toContain(f);
    expect(nomes).toEqual(expect.arrayContaining(["crm_create_task", "crm_update_task", "crm_move_lead_stage", "crm_manage_tags"]));
   }, 60_000); // montar o registro inteiro de ferramentas passa de 15s sob carga

  it("o menu de um admin não abre porta retirada, e as do PipeMax seguem lá", async () => {
    const { permitidos } = await import("@/lib/navigation/interface");
    const hrefs = permitidos(true, "admin", ["agencias", "propostas", "financeiro", "cold_call"], ["propostas", "telefonia"]).map((d) => d.href as string);
    expect(hrefs.filter(hrefRetirado)).toEqual([]);
    expect(hrefs).toEqual(expect.arrayContaining(["/app/inbox", "/app/kanban", "/app/tasks"]));
  });

  it("módulo retirado nunca liga, mesmo com a chave gravada como ligado", () => {
    expect(["propostas", "financeiro", "cold_call"].every(moduloRetirado)).toBe(true);
    expect(moduloRetirado("agencias")).toBe(false);
    expect(moduloRetirado("cobranca")).toBe(false);
  });

  it("a lista de recursos opcionais não oferece interruptor de recurso retirado", async () => {
    const { RECURSOS_OPCIONAIS } = await import("@/lib/recursos-opcionais/catalogo");
    const ids = RECURSOS_OPCIONAIS.map((r) => r.id);
    expect(ids).not.toContain("propostas_da_empresa");
    expect(ids).not.toContain("telefonia_da_empresa");
    expect(RECURSOS_OPCIONAIS.filter((r) => r.href && hrefRetirado(r.href))).toEqual([]);
  });
});

describe("a política vale sempre fora da suíte herdada", () => {
  it("só DISTRO_COMPORTAMENTO_OFICIAL=1 a desliga — e só o setup do vitest a define", () => {
    expect(rotaRetirada("/app/agenda")).not.toBeNull();
    process.env.DISTRO_COMPORTAMENTO_OFICIAL = "1";
    try {
      expect(rotaRetirada("/app/agenda")).toBeNull();
      expect(ferramentaRetirada("crm_book_appointment")).toBe(false);
    } finally {
      delete process.env.DISTRO_COMPORTAMENTO_OFICIAL;
    }
    // ninguém fora dos testes define a variável: nem .env.example, nem compose, nem código
    for (const f of [".env.example", "docker-compose.prod.yml", "lib/env.ts"]) {
      expect(readFileSync(join(RAIZ, f), "utf8"), f).not.toContain("DISTRO_COMPORTAMENTO_OFICIAL");
    }
    expect(readFileSync(join(RAIZ, "tests/setup/vitest.setup.ts"), "utf8")).toContain('DISTRO_COMPORTAMENTO_OFICIAL = "1"');
  });
});
