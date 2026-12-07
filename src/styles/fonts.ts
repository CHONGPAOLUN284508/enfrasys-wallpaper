import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import inter500 from '@fontsource/inter/files/inter-latin-500-normal.woff2?url';
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff2?url';
import inter700 from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import inter700w from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import inter400w from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import inter500w from '@fontsource/inter/files/inter-latin-500-normal.woff?url';
import inter600w from '@fontsource/inter/files/inter-latin-600-normal.woff?url';
import serif from '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2?url';
import serifItalic from '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2?url';
import serifW from '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff?url';
import serifItalicW from '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff?url';

/**
 * Fonts are declared from JS so the same files can be
 *  - embedded as data URIs when DOM elements are rasterized (an SVG image
 *    cannot load the page's web fonts on its own), and
 *  - parsed with opentype.js so text can be extruded into real 3D glyphs
 *    with exactly the outlines the page shows.
 */
export interface Face {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url: string;
  /** WOFF (zlib) copy for opentype.js, which cannot read WOFF2 */
  woff: string;
}

export const FACES: Face[] = [
  { family: 'Inter', weight: 400, style: 'normal', url: inter400, woff: inter400w },
  { family: 'Inter', weight: 500, style: 'normal', url: inter500, woff: inter500w },
  { family: 'Inter', weight: 600, style: 'normal', url: inter600, woff: inter600w },
  { family: 'Inter', weight: 700, style: 'normal', url: inter700, woff: inter700w },
  { family: 'Instrument Serif', weight: 400, style: 'normal', url: serif, woff: serifW },
  { family: 'Instrument Serif', weight: 400, style: 'italic', url: serifItalic, woff: serifItalicW },
];

const faceCss = (src: (u: string) => string) =>
  FACES.map(
    (f) =>
      `@font-face{font-family:'${f.family}';src:url(${src(f.url)}) format('woff2');font-weight:${f.weight};font-style:${f.style};font-display:block;}`,
  ).join('\n');

export function installFonts() {
  const style = document.createElement('style');
  style.textContent = faceCss((u) => u);
  document.head.appendChild(style);
}

let embedded: Promise<string> | null = null;

/** @font-face rules with the fonts inlined, for SVG foreignObject */
export function embeddedFontCss(): Promise<string> {
  if (!embedded) {
    embedded = (async () => {
      const map = new Map<string, string>();
      await Promise.all(
        FACES.map(async (f) => {
          const buf = await (await fetch(f.url)).arrayBuffer();
          let bin = '';
          const bytes = new Uint8Array(buf);
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          map.set(f.url, `data:font/woff2;base64,${btoa(bin)}`);
        }),
      );
      return faceCss((u) => map.get(u)!);
    })();
  }
  return embedded;
}

/** the face that best matches a computed style */
export function faceFor(family: string, weight: number, style: string): Face {
  const fam = family.includes('Instrument') ? 'Instrument Serif' : 'Inter';
  const st = style === 'italic' ? 'italic' : 'normal';
  const cands = FACES.filter((f) => f.family === fam && (fam === 'Inter' || f.style === st));
  let best = cands[0];
  for (const f of cands) if (Math.abs(f.weight - weight) < Math.abs(best.weight - weight)) best = f;
  return best;
}

export async function fontsReady() {
  await Promise.all([
    document.fonts.load("400 100px 'Instrument Serif'"),
    document.fonts.load("italic 400 100px 'Instrument Serif'"),
    document.fonts.load("400 16px 'Inter'"),
    document.fonts.load("500 16px 'Inter'"),
    document.fonts.load("600 16px 'Inter'"),
    document.fonts.load("700 16px 'Inter'"),
  ]);
  await document.fonts.ready;
}
