/**
 * PipeMax: tela de funcionalidade escolhida pela agência por cliente. Com
 * `meta` desligada, `/app/settings/conversoes` (e o que houver abaixo) mostra o aviso de fora do
 * plano. O servidor segue recusando com 403 — ver `components/distro/PortaoDoPlano.tsx`.
 */
import type { ReactNode } from "react";

import { PortaoDoPlano } from "@/components/distro/PortaoDoPlano";

export const dynamic = "force-dynamic";

export default function LayoutDasConversoes({ children }: { children: ReactNode }) {
  return <PortaoDoPlano funcionalidade="meta">{children}</PortaoDoPlano>;
}
