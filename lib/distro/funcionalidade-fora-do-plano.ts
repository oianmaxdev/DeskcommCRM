/**
 * Portão do `requireRole` para as funcionalidades por cliente
 * (lib/distro/funcionalidades.ts). Lê o caminho do header `x-pathname`, que o
 * `proxy.ts` carimba em toda requisição; fora de contexto de requisição, ou
 * em caminho que não é de funcionalidade, não faz nada.
 */
import { headers } from "next/headers";
import type { NextResponse } from "next/server";

import { fail, type ApiError } from "@/lib/api/wrappers";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

import { funcionalidadeDaApi } from "./funcionalidades";
import { modulosDesligadosDoCliente } from "./funcionalidades-do-cliente";

export async function funcionalidadeForaDoPlano(
  orgId: string,
  idioma: Parameters<typeof traduzir>[1],
  requestId?: string,
): Promise<NextResponse<ApiError> | null> {
  let caminho: string | null = null;
  try {
    caminho = (await headers()).get("x-pathname");
  } catch {
    return null;
  }
  const f = caminho ? funcionalidadeDaApi(caminho) : null;
  if (!f) return null;
  const desligados = await modulosDesligadosDoCliente(createAdminClient(), orgId);
  if (!desligados || !desligados.has(f.modulo)) return null;
  return fail(
    "feature_not_in_plan",
    traduzir("Esta funcionalidade não está liberada para esta empresa. Fale com a agência responsável.", idioma),
    403,
    { requestId, details: { funcionalidade: f.id } },
  );
}
