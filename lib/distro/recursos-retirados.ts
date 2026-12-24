/**
 * RECURSOS RETIRADOS DESTA DISTRIBUIÇÃO (PipeMax).
 *
 * Decisão do dono da distribuição (Ian, 22/12/2026, confirmada para a High
 * Media): Prospecção, Agenda (calendário e agendamentos), Telefonia, Propostas
 * comerciais e o Financeiro interno do cliente não fazem parte do PipeMax.
 *
 * ─── Por que um arquivo só, e só desta distribuição ─────────────────────────
 *
 * O fork recebe as versões oficiais por PR (`distro-acompanhar-upstream`). Se a
 * retirada morasse espalhada pelas telas, cada versão oficial que tocasse uma
 * delas desfaria a retirada em silêncio — ou geraria conflito. Aqui a política
 * é DADO, num arquivo que o oficial não tem, e é aplicada em poucos pontos de
 * estrangulamento que cobrem também o que o oficial ACRESCENTAR depois sob os
 * mesmos caminhos:
 *
 *   1. `proxy.ts`              — página retirada volta ao início; API responde 410.
 *                                Cobre tela, rota de API, cron (que é chamado por
 *                                HTTP) e token de integração.
 *   2. `permitidos()`          — menu lateral, hub, ⌘K e barra do celular.
 *   3. `allTools` (MCP)        — o agente de IA não recebe a ferramenta.
 *   4. `modulosLigados()`      — módulo opcional retirado nunca liga.
 *   5. `telefoniaEmUso()`      — telefonia nunca conta como em uso.
 *
 * `tests/unit/distro-recursos-retirados.test.ts` reprova: rota nova sob um
 * prefixo retirado que escape do bloqueio, ferramenta retirada de volta no
 * agente, e qualquer um dos pontos acima sem o gancho.
 *
 * ─── O que NÃO é retirado (nomes parecidos, coisas diferentes) ──────────────
 *
 * - Tarefas e lembretes de follow-up (`/app/tasks`, `crm_tasks`): o Supervisor
 *   Comercial depende dos prazos delas. Agenda ≠ tarefas.
 * - Sugestões de campo e próximas ações da IA (`/app/ai/proposals`,
 *   `/api/v1/leads/proposals`): chamam-se "propostas" no código, mas não são
 *   proposta comercial.
 * - Mensagens agendadas e disparos em massa (`/api/v1/mensagens-agendadas`,
 *   campanhas).
 * - Cobrança das assinaturas do PipeMax (`cobranca`): é a agência cobrando o
 *   cliente, não o financeiro do cliente.
 *
 * ─── Dados ──────────────────────────────────────────────────────────────────
 *
 * Nada é apagado. As tabelas e o histórico ficam onde estão; o que para é a
 * porta (tela, API, IA) e a execução automática (os crons são bloqueados no
 * proxy, então campanha de prospecção pendente não dispara mais).
 *
 * Roda dos dois lados da fronteira (proxy, servidor e navegador): só dados e
 * funções puras, nenhum import.
 */

export type IdDoRecursoRetirado = "prospeccao" | "agenda" | "telefonia" | "propostas" | "financeiro" | "aparencia_por_empresa";

export interface RecursoRetirado {
  id: IdDoRecursoRetirado;
  nome: string;
  /** Telas (sob `/app` ou públicas). */
  paginas: readonly string[];
  /** Rotas de API, crons inclusive. */
  apis: readonly string[];
  /** Ferramentas MCP que o agente de IA deixa de receber. */
  ferramentas: readonly string[];
  /** Módulos opcionais da instalação que nunca ligam. */
  modulos: readonly string[];
  /** Linhas de Recursos opcionais (`lib/recursos-opcionais/catalogo.ts`) que somem da lista. */
  recursosOpcionais: readonly string[];
}

export const RECURSOS_RETIRADOS: readonly RecursoRetirado[] = [
  {
    id: "prospeccao",
    nome: "Prospecção",
    paginas: ["/app/prospecting"],
    apis: ["/api/v1/prospecting", "/api/v1/settings/prospeccao", "/api/v1/cron/prospecting"],
    ferramentas: ["crm_get_prospecting_site_audit"],
    modulos: [],
    recursosOpcionais: [],
  },
  {
    id: "agenda",
    nome: "Agenda",
    paginas: ["/app/agenda", "/app/settings/tenant/agenda", "/vitrine-agenda"],
    apis: [
      "/api/v1/agenda",
      "/api/v1/settings/agenda-apresentacao",
      "/api/v1/contacts/import/agenda",
      "/api/v1/cron/agenda-expira-pendentes",
      "/api/v1/cron/agenda-google-push",
      "/api/v1/cron/agenda-google-refresh",
      "/api/v1/cron/agenda-google-sync",
      "/api/v1/cron/agenda-reminder",
      "/api/v1/cron/agenda-resumo-do-dia",
    ],
    ferramentas: [
      "crm_book_appointment",
      "crm_cancel_appointment",
      "crm_confirm_appointment",
      "crm_find_and_book_appointment",
      "crm_find_free_slots",
      "crm_list_appointments",
      "crm_list_event_types",
      "crm_reschedule_appointment",
      "crm_set_appointment_outcome",
    ],
    modulos: [],
    recursosOpcionais: ["google_agenda", "cliente_pela_agenda", "colegas_mexem_na_agenda"],
  },
  {
    id: "telefonia",
    nome: "Telefonia",
    paginas: ["/app/calls", "/app/cold-call", "/app/settings/voip-trunk"],
    apis: [
      "/api/v1/calls",
      "/api/v1/phone-numbers",
      "/api/v1/voice",
      "/api/v1/voip",
      "/api/v1/cold-call",
      "/api/v1/cron/recover-stuck-calls",
    ],
    ferramentas: [],
    modulos: ["cold_call"],
    recursosOpcionais: ["voz_whatsapp", "telefonia_sip", "voz_da_empresa", "telefonia_da_empresa"],
  },
  {
    id: "propostas",
    nome: "Propostas comerciais",
    paginas: ["/app/proposals", "/app/settings/tenant/proposals"],
    apis: [
      "/api/v1/proposals",
      "/api/v1/settings/proposals",
      "/api/v1/settings/proposal-templates",
      "/api/v1/cron/proposal-expiry",
      "/api/v1/cron/proposta-travada",
      "/api/v1/cron/proposal-acceptance-rate",
      "/api/v1/cron/proposal-promised-not-created",
    ],
    ferramentas: ["crm_draft_proposal", "crm_preparar_proposta"],
    modulos: ["propostas"],
    recursosOpcionais: ["propostas_da_empresa"],
  },
  {
    id: "financeiro",
    nome: "Financeiro",
    paginas: ["/app/settings/tenant/financeiro", "/app/comandas", "/app/faturamento"],
    apis: ["/api/v1/financeiro", "/api/v1/reports/financeiro"],
    ferramentas: [],
    modulos: ["financeiro"],
    recursosOpcionais: [],
  },
  {
    // Identidade única da instalação (pedido da High): a empresa cliente não
    // troca o visual. A Marca por empresa fica, mas sem efeito — ver
    // `lib/distro/identidade.ts`; a tela de Aparência sai.
    id: "aparencia_por_empresa",
    nome: "Aparência por empresa",
    paginas: ["/app/settings/aparencia"],
    apis: [],
    ferramentas: [],
    modulos: [],
    recursosOpcionais: [],
  },
];

/**
 * A política vale SEMPRE em produção, sem variável nenhuma. Só a suíte
 * unitária herdada do oficial a desliga (`DISTRO_COMPORTAMENTO_OFICIAL=1` em
 * `tests/setup/vitest.setup.ts`), para continuar medindo o produto oficial que
 * ela descreve sem que cada versão nova traga dezenas de testes para reescrever;
 * os testes `tests/unit/distro-*` religam e provam a política. No navegador a
 * variável não existe (não é `NEXT_PUBLIC_`), então ali ela vale sempre.
 */
export function politicaDaDistroAtiva(): boolean {
  return typeof process === "undefined" || process.env?.DISTRO_COMPORTAMENTO_OFICIAL !== "1";
}

/** `/app/agenda` cobre `/app/agenda` e `/app/agenda/...`, nunca `/app/agendamentos`. */
function sobPrefixo(caminho: string, prefixo: string): boolean {
  return caminho === prefixo || caminho.startsWith(prefixo + "/");
}

function semConsulta(caminho: string): string {
  const i = caminho.search(/[?#]/);
  const base = i === -1 ? caminho : caminho.slice(0, i);
  return base.length > 1 ? base.replace(/\/+$/, "") : base;
}

/** O recurso retirado que responde por este caminho, ou `null`. */
export function rotaRetirada(caminho: string): { recurso: RecursoRetirado; tipo: "pagina" | "api" } | null {
  if (!politicaDaDistroAtiva()) return null;
  const c = semConsulta(caminho);
  for (const recurso of RECURSOS_RETIRADOS) {
    if (recurso.apis.some((p) => sobPrefixo(c, p))) return { recurso, tipo: "api" };
    if (recurso.paginas.some((p) => sobPrefixo(c, p))) return { recurso, tipo: "pagina" };
  }
  return null;
}

/** Link de tela que não deve ser oferecido nesta distribuição. */
export function hrefRetirado(href: string): boolean {
  return rotaRetirada(href) !== null;
}

const FERRAMENTAS_RETIRADAS = new Set(RECURSOS_RETIRADOS.flatMap((r) => r.ferramentas));
export function ferramentaRetirada(nome: string): boolean {
  return politicaDaDistroAtiva() && FERRAMENTAS_RETIRADAS.has(nome);
}

const MODULOS_RETIRADOS = new Set(RECURSOS_RETIRADOS.flatMap((r) => r.modulos));
export function moduloRetirado(modulo: string): boolean {
  return politicaDaDistroAtiva() && MODULOS_RETIRADOS.has(modulo);
}

const OPCIONAIS_RETIRADOS = new Set(RECURSOS_RETIRADOS.flatMap((r) => r.recursosOpcionais));
/** Linha da lista de Recursos opcionais que esta distribuição não oferece. */
export function recursoOpcionalRetirado(r: { id: string; modulo?: string | null; href?: string | null }): boolean {
  if (!politicaDaDistroAtiva()) return false;
  return OPCIONAIS_RETIRADOS.has(r.id) || (!!r.modulo && moduloRetirado(r.modulo)) || (!!r.href && hrefRetirado(r.href));
}

export function recursoRetirado(id: IdDoRecursoRetirado): boolean {
  return politicaDaDistroAtiva() && RECURSOS_RETIRADOS.some((r) => r.id === id);
}

