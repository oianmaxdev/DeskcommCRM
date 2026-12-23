/**
 * FUNCIONALIDADES QUE A AGÊNCIA ESCOLHE POR CLIENTE (PipeMax).
 *
 * Pedido da High Media: a agência cria o perfil do cliente, escolhe o plano e
 * define quais funcionalidades ele tem. O que é base do produto (conversas,
 * funil, campos, tags, tarefas, relatórios) não entra aqui: está sempre ligado.
 *
 * ─── Onde o estado mora ─────────────────────────────────────────────────────
 *
 * `organization_modules` (organization_id, modulo, estado), a tabela que o
 * núcleo já usa para módulo desligado por empresa. A ausência de linha é
 * LIGADO — cliente existente não perde nada quando esta política entra; a
 * agência desliga explicitamente. Os nomes levam o prefixo `pipemax_` e não
 * constam de `MODULOS_POR_EMPRESA`, então a tela de recursos do próprio cliente
 * não os oferece: quem decide é a agência (`/api/v1/agencia/clientes/[id]/funcionalidades`).
 *
 * ─── Onde é cobrado ─────────────────────────────────────────────────────────
 *
 * - `requireRole` (toda rota autenticada de API): caminho sob `apis` de uma
 *   funcionalidade desligada responde 403 `feature_not_in_plan`.
 * - Os automáticos que agem sozinhos: cron de campanhas, rodada do Supervisor e
 *   envio de conversões — cada um pula a organização que não tem a funcionalidade.
 * - O menu esconde a porta (`paginas`) via `portaForaDoPlano` em `permitidos()`,
 *   e `/app/campaigns` troca a tela pelo aviso de fora do plano (layout próprio).
 *
 * Só dados e funções puras aqui; a leitura do banco está em `funcionalidades-do-cliente.ts`.
 */

export type IdDaFuncionalidade = "disparos" | "supervisor" | "meta";

export interface Funcionalidade {
  id: IdDaFuncionalidade;
  nome: string;
  descricao: string;
  modulo: `pipemax_${string}`;
  paginas: readonly string[];
  apis: readonly string[];
}

export const FUNCIONALIDADES_POR_CLIENTE: readonly Funcionalidade[] = [
  {
    id: "disparos",
    nome: "Disparos em massa",
    descricao: "Campanhas de envio para listas de contatos.",
    modulo: "pipemax_disparos",
    paginas: ["/app/campaigns"],
    apis: ["/api/v1/campaigns", "/api/v1/campaign-templates", "/api/v1/campaign-suppressions"],
  },
  {
    id: "supervisor",
    nome: "Supervisor Comercial",
    descricao: "Leitura das conversas, ações no funil e diagnóstico da equipe.",
    modulo: "pipemax_supervisor",
    paginas: ["/app/analise/supervisor"],
    apis: ["/api/v1/supervisor"],
  },
  {
    id: "meta",
    nome: "Integração com a Meta",
    descricao: "Envio de eventos de conversão para a Meta.",
    modulo: "pipemax_meta",
    paginas: ["/app/settings/conversoes"],
    apis: ["/api/v1/conversions", "/api/v1/plataformas-de-anuncio"],
  },
];

export const MODULOS_DAS_FUNCIONALIDADES: readonly string[] = FUNCIONALIDADES_POR_CLIENTE.map((f) => f.modulo);

function sobPrefixo(caminho: string, prefixo: string): boolean {
  const c = caminho.split(/[?#]/)[0]!.replace(/(.)\/+$/, "$1");
  return c === prefixo || c.startsWith(prefixo + "/");
}

/** A funcionalidade que responde por esta rota de API, ou `null`. */
export function funcionalidadeDaApi(caminho: string): Funcionalidade | null {
  return FUNCIONALIDADES_POR_CLIENTE.find((f) => f.apis.some((p) => sobPrefixo(caminho, p))) ?? null;
}

/** A funcionalidade dona desta tela, ou `null`. */
export function funcionalidadeDaPagina(caminho: string): Funcionalidade | null {
  return FUNCIONALIDADES_POR_CLIENTE.find((f) => f.paginas.some((p) => sobPrefixo(caminho, p))) ?? null;
}

/** Do conjunto de módulos DESLIGADOS da organização, quais funcionalidades ela tem. */
export function funcionalidadesLigadas(desligados: ReadonlySet<string>): IdDaFuncionalidade[] {
  return FUNCIONALIDADES_POR_CLIENTE.filter((f) => !desligados.has(f.modulo)).map((f) => f.id);
}

/**
 * Porta de tela fora do plano, para o MENU (lateral, hub, ⌘K, barra do celular).
 *
 * O menu de todas essas superfícies sai de `permitidos()`, que recebe por
 * organização só a lista de capacidades (`activeOrg.capacidades_ligadas`). Em
 * vez de abrir um parâmetro novo em seis funções e cinco componentes herdados
 * do oficial — cada um, conflito na próxima versão —, o layout de `/app`
 * acrescenta a essa lista uma marca `fora_do_plano:<id>` por funcionalidade
 * desligada, e `permitidos()` pergunta aqui. Os demais leitores da lista só
 * fazem `includes("telefonia")`, então a marca não muda nada para eles.
 *
 * Leitura que falhou não gera marca: a tela abre e a API decide (403
 * `feature_not_in_plan`) — `funcionalidades-do-cliente.ts`.
 */
export type MarcaForaDoPlano = `fora_do_plano:${IdDaFuncionalidade}`;

export function marcasForaDoPlano(desligados: ReadonlySet<string> | null): MarcaForaDoPlano[] {
  if (!desligados) return [];
  return FUNCIONALIDADES_POR_CLIENTE.filter((f) => desligados.has(f.modulo)).map((f) => `fora_do_plano:${f.id}` as const);
}

export function portaForaDoPlano(href: string, capacidades?: readonly string[]): boolean {
  if (!capacidades || capacidades.length === 0) return false;
  const f = funcionalidadeDaPagina(href);
  return f !== null && capacidades.includes(`fora_do_plano:${f.id}`);
}
