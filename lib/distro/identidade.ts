/**
 * IDENTIDADE VISUAL ÚNICA DA INSTALAÇÃO (PipeMax).
 *
 * Pedido da High Media: todos os clientes veem a mesma marca — a da
 * instalação (`platform_branding`), definida pelo dono. A camada de marca da
 * ORGANIZAÇÃO (`organizations.settings.branding`) deixa de valer no resolvedor
 * (`lib/branding/organizacao.ts`), e a action que a grava recusa. Os dados que
 * já existam não são apagados: voltam a valer se a constante for desligada.
 */
import { politicaDaDistroAtiva } from "./recursos-retirados";

/** Função, não constante: a suíte herdada desliga a política (ver `politicaDaDistroAtiva`). */
export function identidadeFixaDaInstalacao(): boolean {
  return politicaDaDistroAtiva();
}
