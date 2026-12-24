"use client";
import { randomId } from "@/lib/random-id";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notifySupportTransition } from "@/components/app/ImpersonateBanner";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { GestaoDoCliente } from "./_gestao-do-cliente";
type Comercial = "em_teste" | "teste_expirado" | "ativa" | "em_atraso" | "cancelada" | "sem_plano";
interface Cliente {
  id: string;
  display_name: string;
  slug: string;
  status: string;
  acesso: "liberado" | "suspenso" | "indisponivel";
  comercial: Comercial;
  plano: { id: string; nome: string } | null;
  trial_ate: string | null;
}
const COMERCIAIS: readonly Comercial[] = ["em_teste", "teste_expirado", "ativa", "em_atraso", "cancelada", "sem_plano"];
/** Literais no t(), para o dicionário alcançar cada rótulo. */
function rotuloComercial(c: Comercial, t: (s: string) => string): string {
  switch (c) {
    case "em_teste":
      return t("Em teste");
    case "teste_expirado":
      return t("Teste expirado");
    case "ativa":
      return t("Assinatura ativa");
    case "em_atraso":
      return t("Pagamento em atraso");
    case "cancelada":
      return t("Cancelado");
    default:
      return t("Sem plano");
  }
}
const TOM_COMERCIAL: Record<Comercial, string> = {
  em_teste: "border-sky-600/40 text-sky-800 dark:text-sky-300",
  teste_expirado: "border-amber-600/50 text-amber-900 dark:text-amber-300",
  ativa: "border-emerald-600/40 text-emerald-800 dark:text-emerald-300",
  em_atraso: "border-red-600/50 text-red-800 dark:text-red-300",
  cancelada: "border-muted-foreground/40 text-muted-foreground",
  sem_plano: "border-muted-foreground/30 text-muted-foreground",
};
interface Lista {
  clientes: Cliente[];
  utilizadas: number;
  limite_clientes: number;
  tem_mais: boolean;
}
export function ClientesDaAgencia() {
  const t = useT();
  const tagDeIdioma = useTagDeIdioma();
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [filtroComercial, setFiltroComercial] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const lista = useQuery({
    placeholderData: (anterior) => anterior,
    queryKey: ["agencia-clientes", pagina, busca, filtroStatus, filtroComercial],
    queryFn: () =>
      apiClient.get<{ data: Lista }>(
        `/api/v1/agencia/clientes?${new URLSearchParams({
          pagina: String(pagina),
          busca,
          ...(filtroStatus ? { status: filtroStatus } : {}),
          ...(filtroComercial ? { comercial: filtroComercial } : {}),
        })}`,
      ),
  });
  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const chave = key ?? randomId();
    setKey(chave);
    try {
      await apiClient.post(
        "/api/v1/agencia/clientes",
        { display_name: nome, slug },
        { idempotencyKey: chave },
      );
      setNome("");
      setSlug("");
      setKey(null);
      await lista.refetch();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  }
  async function abrir(id: string) {
    setBusy(true);
    try {
      await apiClient.post(`/api/v1/agencia/clientes/${id}/abrir`, {});
      notifySupportTransition();
      window.location.assign("/app/inbox");
    } catch (e) {
      showApiError(e);
      setBusy(false);
    }
  }
  if (lista.isPending) return <p className="p-6">{t("Carregando organizações…")}</p>;
  if (lista.isError)
    return (
      <div className="space-y-4 p-6">
        <p role="alert">{t("Não foi possível carregar as organizações.")}</p>
        <Button onClick={() => void lista.refetch()}>{t("Tentar novamente")}</Button>
      </div>
    );
  const dados = lista.data.data;
  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-semibold">{t("Portal de parceiros")}</h1>
      <p>
        {t("Organizações vinculadas")}: {dados.utilizadas} / {dados.limite_clientes}
      </p>
      <form onSubmit={criar} className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">{t("Criar organização cliente")}</h2>
        <label className="block">
          {t("Nome")}
          <Input
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              setKey(null);
            }}
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label className="block">
          {t("Identificador")}
          <Input
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setKey(null);
            }}
            required
            minLength={2}
            maxLength={40}
            pattern="[a-z0-9-]+"
          />
        </label>
        <Button disabled={busy || dados.utilizadas >= dados.limite_clientes}>
          {t("Criar organização cliente")}
        </Button>
        {dados.utilizadas >= dados.limite_clientes && (
          <p role="status">
            {t("Limite atingido. Solicite um aumento ao administrador da plataforma.")}
          </p>
        )}
      </form>
      <div className="flex flex-wrap gap-3">
        <label className="flex-1">
          {t("Buscar cliente")}
          <Input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} maxLength={120} />
        </label>
        <label>
          {t("Situação do acesso")}
          <select className="block h-10 rounded-md border bg-background px-3" value={filtroStatus} onChange={(e) => { setFiltroStatus(e.target.value); setPagina(1); }}>
            <option value="">{t("Todos")}</option>
            <option value="active">{t("Ativos")}</option>
            <option value="suspended">{t("Suspensos")}</option>
          </select>
        </label>
        <label>
          {t("Situação comercial")}
          <select className="block h-10 rounded-md border bg-background px-3" value={filtroComercial} onChange={(e) => { setFiltroComercial(e.target.value); setPagina(1); }}>
            <option value="">{t("Todas")}</option>
            {COMERCIAIS.map((k) => (
              <option key={k} value={k}>{rotuloComercial(k, t)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="space-y-3">
        {dados.clientes.length === 0 ? <p role="status">{t("Nenhum cliente encontrado.")}</p> : null}
        {dados.clientes.map((c) => (
          <div key={c.id} className="space-y-4 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2 className="font-semibold">{c.display_name}</h2>
                <p className="text-sm text-muted-foreground">
                  {c.slug}
                  {c.plano ? ` · ${t("Plano")} ${c.plano.nome}` : ""}
                  {c.comercial === "em_teste" && c.trial_ate
                    ? ` · ${t("teste até")} ${new Date(c.trial_ate).toLocaleDateString(tagDeIdioma)}`
                    : ""}
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className={`rounded-full border px-2 py-0.5 ${TOM_COMERCIAL[c.comercial]}`} title={t("Situação comercial")}>
                    {rotuloComercial(c.comercial, t)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 ${c.acesso === "liberado" ? "border-emerald-600/40 text-emerald-800 dark:text-emerald-300" : "border-red-600/50 text-red-800 dark:text-red-300"}`}
                    title={t("Situação do acesso")}
                  >
                    {c.acesso === "liberado" ? t("Acesso liberado") : c.acesso === "suspenso" ? t("Acesso suspenso") : t("Indisponível")}
                  </span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" aria-expanded={aberto === c.id} onClick={() => setAberto(aberto === c.id ? null : c.id)}>
                  {aberto === c.id ? t("Fechar") : t("Gerenciar")}
                </Button>
                <Button disabled={busy || c.status !== "active"} onClick={() => void abrir(c.id)}>
                  {t("Abrir organização")}
                </Button>
              </div>
            </div>
            {aberto === c.id ? (
              <GestaoDoCliente clienteId={c.id} planoAtualId={c.plano?.id ?? null} aoSalvar={() => void lista.refetch()} />
            ) : null}
          </div>
        ))}
      </div>
      <div className="flex gap-3">
        <Button disabled={pagina === 1 || busy} onClick={() => setPagina((p) => p - 1)}>
          {t("Anterior")}
        </Button>
        <Button disabled={!dados.tem_mais || busy} onClick={() => setPagina((p) => p + 1)}>
          {t("Próxima")}
        </Button>
      </div>
    </div>
  );
}
