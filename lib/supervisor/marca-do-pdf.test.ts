import { describe, expect, it } from "vitest";

import { dimensoesDaImagem } from "./marca-do-pdf";

describe("dimensoesDaImagem", () => {
  it("lê PNG pelo IHDR", () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    expect(dimensoesDaImagem(png)).toEqual({ format: "png", largura: 1, altura: 1 });
  });
  it("lê JPEG pelo SOF0", () => {
    // SOI, APP0 mínimo (len 4), SOF0 com altura 410 e largura 1200
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x9a, 0x04, 0xb0, 0x03, 0, 0, 0, 0, 0, 0]);
    expect(dimensoesDaImagem(jpg)).toEqual({ format: "jpg", largura: 1200, altura: 410 });
  });
  it("SVG e lixo não passam (o PDF não os desenharia)", () => {
    expect(dimensoesDaImagem(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(dimensoesDaImagem(Buffer.alloc(0))).toBeNull();
  });
});
