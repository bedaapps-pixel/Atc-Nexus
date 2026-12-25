/**
 * The pages take the letters of the computer, and the one that runs the tests is not a Windows. So they are read with
 * Selawik, which Microsoft made as wide as Segoe UI (e2e/letters). It has no true minus sign: that one is drawn with
 * another letter here, brought to the width it has in Segoe UI.
 */
import type { BrowserContext } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const letters = [
  { weight: "400", minus: 0.684 },
  { weight: "600", minus: 0.699 },
  { weight: "700", minus: 0.707 },
].map((of) => ({ ...of, file: readFileSync(join(import.meta.dirname, "letters", `selawik-latin-${of.weight}-normal.woff2`)).toString("base64") }));

export async function asOnWindows<T extends BrowserContext>(context: T): Promise<T> {
  await context.addInitScript((of) => {
    const MINUS = 0x2212;
    for (const { weight, minus, file } of of) {
      document.fonts.add(new FontFace("Selawik", Uint8Array.from(atob(file), (c) => c.charCodeAt(0)), { weight }));
      const by = document.createElement("canvas").getContext("2d")!;
      by.font = `${weight} 100px sans-serif`;
      const wide = by.measureText(String.fromCodePoint(MINUS)).width / 100;
      const names = ["Liberation Sans", "DejaVu Sans"].flatMap((n) => [n, `${n} Bold`]);
      document.fonts.add(new FontFace("Selawik minus", names.map((n) => `local("${n}")`).join(","), { weight, unicodeRange: "U+2212", sizeAdjust: `${(minus / wide) * 100}%` } as FontFaceDescriptors));
    }
    for (const face of document.fonts) void face.load();
    const css = new CSSStyleSheet();
    css.replaceSync('.hd-root { --hd-font-latin: Selawik, "Selawik minus" !important }');
    document.adoptedStyleSheets.push(css);
  }, letters);
  return context;
}
