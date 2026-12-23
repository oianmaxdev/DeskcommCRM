/**
 * PipeMax: Disparos em massa é funcionalidade escolhida pela agência por
 * cliente (`lib/distro/funcionalidades.ts`). Este layout cobre toda tela sob
 * `/app/campaigns` — lista, nova, detalhe e ajustes —, inclusive as que o
 * oficial acrescentar: com a funcionalidade desligada, a tela vira o aviso de
 * fora do plano em vez de oferecer "Nova campanha" e falhar no carregamento.
 *
 * O bloqueio de verdade segue no servidor (`requireRole` → 403
 * `feature_not_in_plan`); aqui só se poupa a pessoa de uma tela que não
 * funcionaria. Leitura que falhou ABRE a tela, como no menu.
 */
import type { ReactNode } from "react";

import { ForaDoPlano } from "@/components/distro/ForaDoPlano";
import { modulosDesligadosDoCliente } from "@/lib/distro/funcionalidades-do-cliente";
import { loadAuthUser, resolveActiveOrg } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function LayoutDasCampanhas({ children }: { children: ReactNode }) {
  const user = await loadAuthUser();
  const org = user ? await resolveActiveOrg(user) : null;
  if (org) {
    const desligados = await modulosDesligadosDoCliente(createAdminClient(), org.orgId);
    if (desligados?.has("pipemax_disparos")) return <ForaDoPlano funcionalidade="disparos" />;
  }
  return <>{children}</>;
}
