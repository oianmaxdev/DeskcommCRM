"use client";
/**
 * Tela de quem abre, pelo endereço, uma funcionalidade que a agência não
 * liberou para esta empresa (`lib/distro/funcionalidades.ts`). Substitui a
 * tela inteira: nada de botão de criar nem de lista que falha em seguida — a
 * API recusaria tudo com 403 `feature_not_in_plan`.
 */
import Link from "next/link";
import { Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import type { IdDaFuncionalidade } from "@/lib/distro/funcionalidades";

export function ForaDoPlano({ funcionalidade }: { funcionalidade: IdDaFuncionalidade }) {
  const t = useT();
  const titulo =
    funcionalidade === "disparos"
      ? t("Campanhas não estão liberadas para esta empresa")
      : funcionalidade === "supervisor"
        ? t("O Supervisor Comercial não está liberado para esta empresa")
        : t("A integração com a Meta não está liberada para esta empresa");
  return (
    <main data-testid="fora-do-plano" data-funcionalidade={funcionalidade} className="mx-auto flex max-w-xl flex-col items-start gap-4 px-6 py-16">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Lock className="size-5" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold text-foreground">{titulo}</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t("O plano desta empresa não inclui esta funcionalidade. Para usá-la, fale com a agência responsável pelo seu PipeMax.")}
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t("Seus contatos, conversas e funis continuam disponíveis normalmente.")}
      </p>
      <Link href="/app/inbox" className={buttonVariants({ variant: "default" })}>
        {t("Ir para o Inbox")}
      </Link>
    </main>
  );
}
