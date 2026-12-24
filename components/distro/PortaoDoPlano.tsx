/**
 * PipeMax: portão de TELA das funcionalidades escolhidas pela agência por
 * cliente (`lib/distro/funcionalidades.ts`). Usado no layout de cada tela de
 * funcionalidade — cobre a tela e tudo o que o oficial acrescentar abaixo
 * dela. Com a funcionalidade desligada, a tela vira o aviso de fora do plano
 * em vez de abrir e falhar no carregamento.
 *
 * O bloqueio de verdade é do servidor (`requireRole` → 403
 * `feature_not_in_plan`); aqui só se poupa a pessoa de uma tela que não
 * funcionaria. Leitura que falhou ABRE a tela, como no menu.
 */
import type { ReactNode } from "react";

import { ForaDoPlano } from "@/components/distro/ForaDoPlano";
import { FUNCIONALIDADES_POR_CLIENTE, type IdDaFuncionalidade } from "@/lib/distro/funcionalidades";
import { modulosDesligadosDoCliente } from "@/lib/distro/funcionalidades-do-cliente";
import { loadAuthUser, resolveActiveOrg } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PortaoDoPlano({ funcionalidade, children }: { funcionalidade: IdDaFuncionalidade; children: ReactNode }) {
  const user = await loadAuthUser();
  const org = user ? await resolveActiveOrg(user) : null;
  if (org) {
    const modulo = FUNCIONALIDADES_POR_CLIENTE.find((f) => f.id === funcionalidade)!.modulo;
    const desligados = await modulosDesligadosDoCliente(createAdminClient(), org.orgId);
    if (desligados?.has(modulo)) return <ForaDoPlano funcionalidade={funcionalidade} />;
  }
  return <>{children}</>;
}
