import { wallpaperUrl } from '../art/art';

/**
 * Faces for the two pieces of the page that sank with the 404: a call to
 * action and a catalog card. Painted on canvas at `pr` px per content px, in
 * the page's own type (Inter), so they match the UI above the water.
 */

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** the label of the pill; the pill's own colour comes from its lacquer */
export function ctaPrint(w: number, h: number, u: number, pr: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * pr);
  cv.height = Math.ceil(h * pr);
  const c = cv.getContext('2d')!;
  c.scale(pr, pr);
  const label = 'Take me home';
  c.font = `600 ${21 * u}px Inter`;
  const tw = c.measureText(label).width;
  const r = h * 0.33;
  const gap = 14 * u;
  const x0 = (w - (tw + gap + r * 2)) / 2;
  c.fillStyle = '#121314';
  c.textBaseline = 'middle';
  c.fillText(label, x0, h / 2 + 0.5 * u);
  // an arrow in a dark disc
  const cx = x0 + tw + gap + r;
  c.beginPath();
  c.arc(cx, h / 2, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#f4f5f7';
  c.lineWidth = 2.4 * u;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const a = r * 0.42;
  c.beginPath();
  c.moveTo(cx - a, h / 2);
  c.lineTo(cx + a, h / 2);
  c.moveTo(cx + a * 0.15, h / 2 - a * 0.85);
  c.lineTo(cx + a, h / 2);
  c.lineTo(cx + a * 0.15, h / 2 + a * 0.85);
  c.stroke();
  return cv;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });

/** a catalog card: photo, a "New" tag, title, meta line and a link */
export async function cardPrint(w: number, h: number, radius: number, u: number, pr: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * pr);
  cv.height = Math.ceil(h * pr);
  const c = cv.getContext('2d')!;
  c.scale(pr, pr);
  // the card
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#202327');
  bg.addColorStop(1, '#15171a');
  rr(c, 0, 0, w, h, radius);
  c.fillStyle = bg;
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.09)';
  c.lineWidth = 1.2 * u;
  rr(c, 0.6 * u, 0.6 * u, w - 1.2 * u, h - 1.2 * u, radius - 0.6 * u);
  c.stroke();
  // the photo, cropped to fill
  const m = 11 * u;
  const ih = h * 0.56;
  const img = await loadImage(wallpaperUrl);
  c.save();
  rr(c, m, m, w - 2 * m, ih, radius - m * 0.6);
  c.clip();
  const iw = w - 2 * m;
  const s = Math.max(iw / img.width, ih / img.height);
  const sw = iw / s;
  const sh = ih / s;
  c.drawImage(img, (img.width - sw) * 0.5, (img.height - sh) * 0.42, sw, sh, m, m, iw, ih);
  // a soft shade at the foot of the photo
  const sg = c.createLinearGradient(0, m + ih * 0.55, 0, m + ih);
  sg.addColorStop(0, 'rgba(0,0,0,0)');
  sg.addColorStop(1, 'rgba(0,0,0,0.35)');
  c.fillStyle = sg;
  c.fillRect(m, m, iw, ih);
  c.restore();
  // "New" tag on the photo
  c.font = `600 ${11.5 * u}px Inter`;
  const tag = 'NEW';
  const tgw = c.measureText(tag).width + 16 * u;
  rr(c, m + 10 * u, m + 10 * u, tgw, 22 * u, 11 * u);
  c.fillStyle = 'rgba(255,255,255,0.88)';
  c.fill();
  c.fillStyle = '#16181b';
  c.textBaseline = 'middle';
  c.fillText(tag, m + 18 * u, m + 21.5 * u);
  // title, meta, link
  const ty = m + ih + 26 * u;
  c.fillStyle = '#f3f4f5';
  c.font = `600 ${19 * u}px Inter`;
  c.fillText('Tide Pool Kit', m + 4 * u, ty);
  c.fillStyle = 'rgba(178,183,188,0.9)';
  c.font = `500 ${13.5 * u}px Inter`;
  c.fillText('24 components · TideLab', m + 4 * u, ty + 25 * u);
  c.fillStyle = '#9fe6dc';
  c.font = `600 ${13.5 * u}px Inter`;
  const link = 'View  →';
  c.fillText(link, w - m - 4 * u - c.measureText(link).width, ty + 25 * u);
  return cv;
}
