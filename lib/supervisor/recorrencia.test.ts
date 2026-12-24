import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BancoEmMemoria } from "./testing/banco-em-memoria";
import { comTravaDoDiagnostico, periodoDoProximoDiagnostico } from "./recorrencia";

const agora = new Date("2026-12-22T15:00:00Z");
let banco: BancoEmMemoria;
const periodo = () => periodoDoProximoDiagnostico(banco as unknown as SupabaseClient, "agencia", "semanal", agora);
const lida = (org = "agencia", status = "analyzed", em = "2026-12-21T15:00:00Z", criada = "2026-12-21T15:30:00Z") => banco.linhas("supervisor_runs").push({ id: "leitura", organization_id: org, status, last_message_at: em, created_at: criada });
const relatorio = (status: string, quantidade = 0, org = "agencia", recurring = true, created_at = "2026-12-22T14:00:00Z") => banco.linhas("supervisor_reports").push({ organization_id: org, recurring, status, conversations_analyzed: quantidade, created_at });
beforeEach(() => { banco = new BancoEmMemoria(); });
describe("agendamento do diagnóstico", () => {
  it("aguarda leituras e não grava relatórios vazios", async () => { expect(await periodo()).toBeNull(); });
  it("relatório vazio anterior não bloqueia a leitura que chegou depois dele", async () => {
    relatorio("insufficient", 0, "agencia", true, "2026-12-21T10:00:00Z"); lida(); expect(await periodo()).not.toBeNull();
  });
  it("não repete tentativa vazia sem leitura nova (não grava uma linha por batida)", async () => {
    lida(); relatorio("insufficient", 0, "agencia", true, "2026-12-22T14:00:00Z"); expect(await periodo()).toBeNull();
  });
  it("tentativa vazia de janela anterior não segura a janela atual", async () => {
    lida(); relatorio("insufficient", 0, "agencia", true, "2026-12-10T14:00:00Z"); expect(await periodo()).not.toBeNull();
  });
  it("somente relatório concluído com conteúdo ocupa a semana", async () => {
    relatorio("done", 1); lida(); expect(await periodo()).toBeNull();
  });
  it("done sem atendimentos e relatório falho não ocupam a semana", async () => {
    relatorio("done"); relatorio("failed", 2); lida(); expect(await periodo()).not.toBeNull();
  });
  it("erro de consulta lança em vez de parecer ausência de relatório", async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ gt: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) }) }) }) }) }) }) }) };
    await expect(periodoDoProximoDiagnostico(db as unknown as SupabaseClient, "agencia", "semanal", agora)).rejects.toThrow(/boom/);
  });
  it("relatórios manuais ou de outra organização não alteram a cadência", async () => {
    relatorio("done", 2, "outra"); relatorio("done", 2, "agencia", false); lida(); expect(await periodo()).not.toBeNull();
  });
  it("não considera leituras falhas, fora do período ou de outra organização", async () => {
    lida("outra"); lida("agencia", "failed"); lida("agencia", "analyzed", "2026-12-01T15:00:00Z"); expect(await periodo()).toBeNull();
  });
  it("aceita leitura ambígua, como o diagnóstico", async () => { lida("agencia", "ambiguous"); expect(await periodo()).not.toBeNull(); });
  it("gera novamente ao vencer sete dias, mesmo havendo tentativa vazia recente", async () => {
    relatorio("done", 3, "agencia", true, "2026-12-15T15:00:00Z"); relatorio("insufficient", 0, "agencia", true, "2026-12-20T15:00:00Z"); lida(); expect(await periodo()).not.toBeNull();
  });
  it("recorrência desligada não consulta o banco", async () => {
    const db = { from: vi.fn() }; expect(await periodoDoProximoDiagnostico(db as unknown as SupabaseClient, "agencia", "desligado", agora)).toBeNull(); expect(db.from).not.toHaveBeenCalled();
  });
});

describe("trava do diagnóstico recorrente", () => {
  function poolFalso() {
    const tomadas = new Set<string>();
    const consultas: string[] = [];
    let soltos = 0;
    const pool = {
      connect: async () => ({
        query: async (sql: string, [chave]: [string]) => {
          consultas.push(sql);
          if (sql.includes("pg_try_advisory_lock")) {
            if (tomadas.has(chave)) return { rows: [{ ok: false }] };
            tomadas.add(chave);
            return { rows: [{ ok: true }] };
          }
          tomadas.delete(chave);
          return { rows: [] };
        },
        release: () => { soltos += 1; },
      }),
    };
    return { pool: pool as never, consultas, soltos: () => soltos };
  }

  it("a segunda geração simultânea da mesma organização não roda", async () => {
    const { pool } = poolFalso();
    let soltar!: () => void;
    const primeira = comTravaDoDiagnostico(pool, "org-a", () => new Promise<string>((r) => { soltar = () => r("feito"); }));
    await new Promise((r) => setTimeout(r, 0));
    const fn = vi.fn(async () => "duplicado");
    expect(await comTravaDoDiagnostico(pool, "org-a", fn)).toBeNull();
    expect(fn).not.toHaveBeenCalled();
    soltar();
    expect(await primeira).toBe("feito");
  });

  it("organizações diferentes não se bloqueiam, e a trava é solta mesmo com erro", async () => {
    const { pool, soltos } = poolFalso();
    await expect(comTravaDoDiagnostico(pool, "org-a", async () => { throw new Error("modelo caiu"); })).rejects.toThrow("modelo caiu");
    expect(await comTravaDoDiagnostico(pool, "org-a", async () => 1)).toBe(1);
    expect(await comTravaDoDiagnostico(pool, "org-b", async () => 2)).toBe(2);
    expect(soltos()).toBe(3);
  });
});
