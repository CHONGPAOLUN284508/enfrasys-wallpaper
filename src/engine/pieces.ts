import { embeddedFontCss, faceFor } from '../styles/fonts';
import { SITE_CSS } from '../site/siteCss';

/**
 * Reading the live site: which elements break loose, where they are, what
 * they are made of, and a pixel-exact picture of each (rasterized through an
 * SVG foreignObject with the page's own stylesheet and fonts).
 */

export type PieceKind = 'glyph' | 'text' | 'plate' | 'object';

export interface Piece {
  id: string;
  el: HTMLElement;
  kind: PieceKind;
  mat: string;
  density: number;
  layer: 'far' | 'back' | 'mid' | 'front';
  depth: number;
  /** content px, y down */
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  /** type */
  run?: { chars: { ch: string; x: number }[]; baseline: number; fontSize: number; fontUrl: string; color: [number, number, number, number] };
}

function parseColor(c: string): [number, number, number, number] {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return [0.94, 0.91, 0.87, 1];
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
}

/**
 * Measure every [data-phys] element relative to the content element.
 * `scale` converts client px to content px (stage scale × window scale);
 * valid while the window is not rotated.
 */
export function collectPieces(site: HTMLElement, scale: number): Piece[] {
  const root = site.getBoundingClientRect();
  const out: Piece[] = [];
  const els = Array.from(site.querySelectorAll<HTMLElement>('[data-phys]'));
  for (const el of els) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const kind = el.dataset.phys as PieceKind;
    const unit = parseFloat(getComputedStyle(site).getPropertyValue('--u')) || 1;
    const p: Piece = {
      id: el.dataset.id || `p${out.length}`,
      el,
      kind,
      mat: el.dataset.mat || 'glass',
      density: parseFloat(el.dataset.density || '0.7'),
      layer: (el.dataset.layer as 'far' | 'back' | 'mid' | 'front') || 'front',
      depth: parseFloat(el.dataset.depth || '10') * Math.max(0.6, unit),
      x: (r.left - root.left) / scale,
      y: (r.top - root.top) / scale,
      w: r.width / scale,
      h: r.height / scale,
      radius: parseFloat(cs.borderTopLeftRadius) || 0,
    };
    if (kind === 'glyph' || kind === 'text') {
      const fontSize = parseFloat(cs.fontSize);
      const weight = parseInt(cs.fontWeight, 10) || 400;
      const face = faceFor(cs.fontFamily, weight, cs.fontStyle);
      // baseline from a zero-size inline-block marker
      let marker = el.querySelector<HTMLElement>(':scope > .aq-bl');
      let temp = false;
      if (!marker) {
        marker = document.createElement('i');
        marker.className = 'aq-bl';
        el.appendChild(marker);
        temp = true;
      }
      const baseline = (marker.getBoundingClientRect().top - r.top) / scale;
      if (temp) marker.remove();
      const chars: { ch: string; x: number }[] = [];
      const range = document.createRange();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const t = node.textContent || '';
        for (let i = 0; i < t.length; i++) {
          if (!t[i].trim()) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const cr = range.getBoundingClientRect();
          chars.push({ ch: t[i], x: (cr.left - r.left) / scale });
        }
      }
      p.run = { chars, baseline, fontSize, fontUrl: face.woff, color: parseColor(cs.color) };
    }
    out.push(p);
  }
  return out;
}

let fontCss: string | null = null;

/** rasterize one element at `res` px per content px into a canvas */
export async function rasterize(el: HTMLElement, site: HTMLElement, w: number, h: number, res: number): Promise<HTMLCanvasElement> {
  if (!fontCss) fontCss = await embeddedFontCss();
  const unit = getComputedStyle(site).getPropertyValue('--u').trim() || '1';
  const layoutCls = Array.from(site.classList).filter((c) => /^aq-(wide|compact|portrait)$/.test(c));
  const clone = el.cloneNode(true) as HTMLElement;
  // nested pieces have their own bodies
  clone.querySelectorAll<HTMLElement>('[data-phys]').forEach((c) => (c.style.visibility = 'hidden'));
  clone.removeAttribute('data-phys');
  clone.style.margin = '0';
  clone.style.position = 'relative';
  clone.style.left = '0';
  clone.style.top = '0';
  clone.style.transform = 'none';
  clone.style.width = `${w}px`;
  clone.style.height = `${h}px`;
  clone.style.boxShadow = 'none';
  clone.style.visibility = 'visible';
  clone.style.animation = 'none';
  // copy a few inherited properties the clone loses outside its parents
  const cs = getComputedStyle(el);
  clone.style.fontSize = cs.fontSize;
  clone.style.lineHeight = cs.lineHeight;
  clone.style.fontFamily = cs.fontFamily;
  clone.style.fontWeight = cs.fontWeight;
  clone.style.fontStyle = cs.fontStyle;
  clone.style.color = cs.color;
  clone.style.letterSpacing = cs.letterSpacing;
  clone.style.whiteSpace = 'nowrap';
  const wrap = document.createElement('div');
  wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrap.className = ['aq-vars', ...layoutCls].join(' ');
  wrap.setAttribute('style', `--u:${unit};width:${w}px;height:${h}px;margin:0;padding:0;overflow:visible;background:transparent;`);
  const style = document.createElement('style');
  style.textContent = fontCss + SITE_CSS;
  wrap.appendChild(style);
  wrap.appendChild(clone);
  const xhtml = new XMLSerializer().serializeToString(wrap);
  const W = Math.ceil(w * res);
  const H = Math.ceil(h * res);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.decoding = 'async';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, W, H);
  return c;
}

/** the site with every piece hidden: the back wall of the tank */
export async function rasterizeBackground(site: HTMLElement, w: number, h: number, res: number) {
  if (!fontCss) fontCss = await embeddedFontCss();
  const bg = site.querySelector<HTMLElement>('.aq-bg');
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * res);
  c.height = Math.ceil(h * res);
  if (!bg) return c;
  const canvas = await rasterize(bg, site, w, h, res);
  c.getContext('2d')!.drawImage(canvas, 0, 0);
  return c;
}
