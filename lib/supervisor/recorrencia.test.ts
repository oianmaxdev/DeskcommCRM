import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BancoEmMemoria } from "./testing/banco-em-memoria";
import { periodoDoProximoDiagnostico } from "./recorrencia";

const agora = new Date("2026-12-22T15:00:00Z");
let banco: BancoEmMemoria;
const periodo = () => periodoDoProximoDiagnostico(banco as unknown as SupabaseClient, "agencia", "semanal", agora);
const lida = (org = "agencia", status = "analyzed", em = "2026-12-21T15:00:00Z") => banco.linhas("supervisor_runs").push({ id: "leitura", organization_id: org, status, last_message_at: em });
const relatorio = (status: string, quantidade = 0, org = "agencia", recurring = true, created_at = "2026-12-22T14:00:00Z") => banco.linhas("supervisor_reports").push({ organization_id: org, recurring, status, conversations_analyzed: quantidade, created_at });
beforeEach(() => { banco = new BancoEmMemoria(); });
describe("agendamento do diagnóstico", () => {
  it("aguarda leituras e não grava relatórios vazios", async () => { expect(await periodo()).toBeNull(); });
  it("relatório vazio anterior não bloqueia a primeira leitura", async () => {
    relatorio("insufficient"); lida(); expect(await periodo()).not.toBeNull();
  });
  it("somente relatório concluído com conteúdo ocupa a semana", async () => {
    relatorio("done", 1); lida(); expect(await periodo()).toBeNull();
  });
  it("done sem atendimentos e relatório falho não ocupam a semana", async () => {
    relatorio("done"); relatorio("failed", 2); lida(); expect(await periodo()).not.toBeNull();
  });
  it("relatórios manuais ou de outra organização não alteram a cadência", async () => {
    relatorio("done", 2, "outra"); relatorio("done", 2, "agencia", false); lida(); expect(await periodo()).not.toBeNull();
  });
  it("não considera leituras falhas, fora do período ou de outra organização", async () => {
    lida("outra"); lida("agencia", "failed"); lida("agencia", "analyzed", "2026-12-01T15:00:00Z"); expect(await periodo()).toBeNull();
  });
  it("aceita leitura ambígua, como o diagnóstico", async () => { lida("agencia", "ambiguous"); expect(await periodo()).not.toBeNull(); });
  it("gera novamente ao vencer sete dias, mesmo havendo tentativa vazia recente", async () => {
    relatorio("done", 3, "agencia", true, "2026-12-15T15:00:00Z"); relatorio("insufficient"); lida(); expect(await periodo()).not.toBeNull();
  });
  it("recorrência desligada não consulta o banco", async () => {
    const db = { from: vi.fn() }; expect(await periodoDoProximoDiagnostico(db as unknown as SupabaseClient, "agencia", "desligado", agora)).toBeNull(); expect(db.from).not.toHaveBeenCalled();
  });
});
