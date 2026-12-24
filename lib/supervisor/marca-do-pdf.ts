/**
 * A marca do PDF do diagnóstico: a da INSTALAÇÃO, igual para todo cliente.
 *
 * O logo é lido do Storage ANTES de renderizar e entregue em bytes ao
 * @react-pdf. Passar a URL faria o renderizador buscar a imagem pela rede no
 * meio do documento — sem prazo, e uma falha ali derrubaria o download inteiro.
 * Aqui há prazo, e qualquer falha (sem logo, bucket fora, formato que o PDF não
 * desenha) degrada para o NOME da marca no cabeçalho. Nunca lança: o relatório
 * vale mais que o logo.
 */
import { BUCKET_DE_LOGOS } from "@/lib/branding/logo";
import { marcaDaInstalacao } from "@/lib/branding/instalacao";
import { marcaDaSaida } from "@/lib/branding/saida";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

import type { MarcaDoPdf } from "./relatorio-pdf";

const PRAZO_DO_LOGO_MS = 3000;

/** Largura/altura de um PNG (IHDR) ou JPEG (SOFn); `null` se não for nenhum dos dois. */
export function dimensoesDaImagem(b: Buffer): { format: "png" | "jpg"; largura: number; altura: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("ascii", 12, 16) === "IHDR") {
    return { format: "png", largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marcador = b[i + 1]!;
      const tamanho = b.readUInt16BE(i + 2);
      if (marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador)) {
        return { format: "jpg", altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
      }
      i += 2 + tamanho;
    }
  }
  return null;
}

async function bytesDoLogo(caminho: string): Promise<Buffer | null> {
  const prazo = new Promise<null>((r) => setTimeout(() => r(null), PRAZO_DO_LOGO_MS).unref?.());
  const leitura = (async () => {
    const { data, error } = await createAdminClient().storage.from(BUCKET_DE_LOGOS).download(caminho);
    if (error || !data) throw new Error(error?.message ?? "logo vazio");
    return Buffer.from(await data.arrayBuffer());
  })();
  return Promise.race([leitura, prazo]);
}

export async function marcaDoPdf(): Promise<MarcaDoPdf> {
  const saida = await marcaDaSaida(null);
  const marca: MarcaDoPdf = { nome: saida.nome, accent: saida.accent, logo: null };
  try {
    const linha = await marcaDaInstalacao();
    const caminho = linha?.logo_path?.trim();
    if (!caminho) return marca;
    const bytes = await bytesDoLogo(caminho);
    const dim = bytes ? dimensoesDaImagem(bytes) : null;
    if (!bytes || !dim || dim.altura === 0) return marca;
    return { ...marca, logo: { data: bytes, format: dim.format, proporcao: dim.largura / dim.altura } };
  } catch (err) {
    logger.warn("[supervisor.pdf] logo da instalação indisponível; PDF segue com o nome", {
      error: err instanceof Error ? err.message : String(err),
    });
    return marca;
  }
}
