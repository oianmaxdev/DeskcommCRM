/**
 * Situação COMERCIAL de um cliente no portal da agência — separada do ACESSO.
 *
 * Duas perguntas, duas fontes, nunca misturadas:
 *  - Acesso: `organizations.status` (active / suspended / redacted / archived).
 *    Suspenso é suspenso — pode ser por cobrança, por decisão administrativa ou
 *    por LGPD; o portal não o rotula como "expirado".
 *  - Comercial: `cobranca_assinaturas` (estado + trial_ate), que é escrita pela
 *    sincronização com o provedor e pela régua (lib/cobranca). Daqui só se lê.
 *
 * "Teste expirado" é derivado, não gravado: estado `trial` com `trial_ate` no
 * passado — a mesma conta que `lib/cobranca/troca.ts` faz para `emTeste`.
 */

export type SituacaoComercial = "em_teste" | "teste_expirado" | "ativa" | "em_atraso" | "cancelada" | "sem_plano";

export const ROTULO_DA_SITUACAO: Record<SituacaoComercial, string> = {
  em_teste: "Em teste",
  teste_expirado: "Teste expirado",
  ativa: "Ativo",
  em_atraso: "Pagamento em atraso",
  cancelada: "Cancelado",
  sem_plano: "Sem plano",
};

export function situacaoComercial(
  assinatura: { estado: string; trial_ate: string | null } | null,
  agora: Date,
): SituacaoComercial {
  if (!assinatura) return "sem_plano";
  switch (assinatura.estado) {
    case "trial":
      return assinatura.trial_ate !== null && Date.parse(assinatura.trial_ate) <= agora.getTime() ? "teste_expirado" : "em_teste";
    case "ativa":
      return "ativa";
    case "em_atraso":
      return "em_atraso";
    case "cancelada":
      return "cancelada";
    default:
      return "sem_plano";
  }
}

export type SituacaoDoAcesso = "liberado" | "suspenso" | "indisponivel";

export function situacaoDoAcesso(status: string): SituacaoDoAcesso {
  if (status === "active") return "liberado";
  if (status === "suspended") return "suspenso";
  return "indisponivel";
}
