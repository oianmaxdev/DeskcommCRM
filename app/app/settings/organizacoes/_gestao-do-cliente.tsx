"use client";
/**
 * Gestão de um cliente pela agência: plano e funcionalidades.
 * Preço, teste e limites vêm do plano que o dono da instalação cadastrou —
 * esta tela só escolhe entre eles. O servidor recusa o que a agência não pode.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

interface Plano {
  id: string;
  nome: string;
  preco_cents: number;
  moeda: string;
  intervalo: string;
  trial_dias: number;
}
interface Funcionalidade {
  id: string;
  nome: string;
  descricao: string;
  ligada: boolean;
}

function preco(p: Plano): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: p.moeda.toUpperCase() }).format(p.preco_cents / 100);
}

export function GestaoDoCliente({ clienteId, planoAtualId, aoSalvar }: { clienteId: string; planoAtualId: string | null; aoSalvar: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const planos = useQuery({
    queryKey: ["agencia-planos"],
    queryFn: () => apiClient.get<{ data: { cobranca_ligada: boolean; planos: Plano[] } }>("/api/v1/agencia/planos"),
  });
  const funcs = useQuery({
    queryKey: ["agencia-funcionalidades", clienteId],
    queryFn: () => apiClient.get<{ data: { funcionalidades: Funcionalidade[] } }>(`/api/v1/agencia/clientes/${clienteId}/funcionalidades`),
  });
  const [plano, setPlano] = useState(planoAtualId ?? "");
  const [ligadas, setLigadas] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const atuais = funcs.data?.data.funcionalidades ?? [];
  // Literais no t(): o servidor manda o id; o texto em cada idioma mora no dicionário.
  const nomeDa = (f: Funcionalidade) =>
    f.id === "disparos" ? t("Disparos em massa") : f.id === "supervisor" ? t("Supervisor Comercial") : f.id === "meta" ? t("Integração com a Meta") : f.nome;
  const descricaoDa = (f: Funcionalidade) =>
    f.id === "disparos"
      ? t("Campanhas de envio para listas de contatos.")
      : f.id === "supervisor"
        ? t("Leitura das conversas, ações no funil e diagnóstico da equipe.")
        : f.id === "meta"
          ? t("Envio de eventos de conversão para a Meta.")
          : f.descricao;
  const marcadas = ligadas ?? atuais.filter((f) => f.ligada).map((f) => f.id);

  async function salvarPlano() {
    if (!plano || plano === planoAtualId) return;
    setBusy(true);
    setAviso(null);
    try {
      const r = await apiClient.put<{ data: { quando: string; vale_a_partir_de?: string | null } }>(`/api/v1/agencia/clientes/${clienteId}/plano`, { plano_id: plano });
      setAviso(r.data.quando === "agendado" ? t("Troca agendada para a próxima cobrança.") : t("Plano atualizado."));
      aoSalvar();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  }
  async function salvarFuncionalidades() {
    setBusy(true);
    setAviso(null);
    try {
      await apiClient.put(`/api/v1/agencia/clientes/${clienteId}/funcionalidades`, { ligadas: marcadas });
      setLigadas(null);
      await qc.invalidateQueries({ queryKey: ["agencia-funcionalidades", clienteId] });
      setAviso(t("Funcionalidades salvas."));
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 border-t pt-4 md:grid-cols-2">
      <section aria-labelledby={`plano-${clienteId}`} className="space-y-3">
        <h3 id={`plano-${clienteId}`} className="text-sm font-semibold">{t("Plano")}</h3>
        {planos.isPending ? (
          <p className="text-sm text-muted-foreground">{t("Carregando planos…")}</p>
        ) : !planos.data?.data.cobranca_ligada ? (
          <p className="text-sm text-muted-foreground">{t("A cobrança de planos está desligada nesta instalação.")}</p>
        ) : planos.data.data.planos.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Nenhum plano cadastrado. O administrador da plataforma cadastra os planos em Cobrança.")}</p>
        ) : (
          <>
            <select
              aria-label={t("Plano do cliente")}
              className="block h-10 w-full rounded-md border bg-background px-3"
              value={plano}
              onChange={(e) => setPlano(e.target.value)}
            >
              <option value="">{t("Sem plano")}</option>
              {planos.data.data.planos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome} — {preco(p)}/{p.intervalo === "ano" ? t("ano") : t("mês")}
                  {p.trial_dias > 0 ? ` · ${p.trial_dias} ${t("dias de teste")}` : ""}
                </option>
              ))}
            </select>
            <Button size="sm" disabled={busy || !plano || plano === planoAtualId} onClick={() => void salvarPlano()}>
              {t("Salvar plano")}
            </Button>
          </>
        )}
      </section>
      <section aria-labelledby={`funcs-${clienteId}`} className="space-y-3">
        <h3 id={`funcs-${clienteId}`} className="text-sm font-semibold">{t("Funcionalidades")}</h3>
        {funcs.isPending ? (
          <p className="text-sm text-muted-foreground">{t("Carregando…")}</p>
        ) : funcs.isError ? (
          <p role="alert" className="text-sm">{t("Não foi possível carregar as funcionalidades.")}</p>
        ) : (
          <>
            <ul className="space-y-2">
              {atuais.map((f) => (
                <li key={f.id}>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-primary"
                      checked={marcadas.includes(f.id)}
                      onChange={(e) =>
                        setLigadas(e.target.checked ? [...marcadas, f.id] : marcadas.filter((x) => x !== f.id))
                      }
                    />
                    <span>
                      <span className="block text-sm font-medium">{nomeDa(f)}</span>
                      <span className="block text-xs text-muted-foreground">{descricaoDa(f)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {t("Conversas, funil, campos, tags, tarefas e relatórios fazem parte de todos os clientes.")}
            </p>
            <Button size="sm" disabled={busy || ligadas === null} onClick={() => void salvarFuncionalidades()}>
              {t("Salvar funcionalidades")}
            </Button>
          </>
        )}
      </section>
      {aviso ? <p role="status" className="text-sm md:col-span-2">{aviso}</p> : null}
    </div>
  );
}
