import { currentSeason, sky, skyImage, SKY_HORIZON, titleImage, TITLE_WORDS, wordTheme } from './ambience';

/** the words (?eye=…&h1=…&sub1=…&sub2=… swap them: films use it for their title shots) */
function pageWords() {
  const q = new URLSearchParams(location.search);
  return {
    eye: q.get('eye') ?? 'OOPS · 404',
    h1: q.get('h1') ?? 'Lost at Sea',
    sub1: q.get('sub1') ?? 'The page drifted away. Give it a shake',
    sub2: q.get('sub2') ?? 'and bring it back to shore.',
  };
}

/** the sky with its glow and grain, ready for the words; `horizon`: where the sea's horizon goes (px from the top) */
function backdrop(W: number, H: number, pr: number, horizon = H * SKY_HORIZON) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * pr);
  c.height = Math.ceil(H * pr);
  const ctx = c.getContext('2d')!;
  ctx.scale(pr, pr);
  const pic = skyImage();
  if (pic) {
    // the rendered sky, scaled to cover the page with its horizon on the water line
    const iw = pic.naturalWidth;
    const ih = pic.naturalHeight;
    const s = Math.max(W / iw, horizon / (SKY_HORIZON * ih), (H - horizon) / ((1 - SKY_HORIZON) * ih));
    ctx.drawImage(pic, (W - iw * s) / 2, horizon - SKY_HORIZON * ih * s, iw * s, ih * s);
    // under the water line the tank shows deep water, not the sea seen from the air:
    // sky colours over the rendered sea, darkening with depth (the horizon glow would turn it brown at dusk)
    const sk = sky();
    const deep = ctx.createLinearGradient(0, horizon, 0, H);
    deep.addColorStop(0, sk.stops[1]);
    deep.addColorStop(1, sk.stops[0]);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = deep;
    ctx.fillRect(0, horizon, W, H - horizon);
    if (currentSeason() === 'rainy') {
      ctx.fillStyle = 'rgba(58,64,72,0.5)';
      ctx.fillRect(0, horizon, W, H - horizon);
    }
    ctx.globalAlpha = 1;
    return { c, ctx };
  }
  // the painted sky for the time of day (see ambience.ts), till the picture loads
  const sk = sky();
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, sk.stops[0]);
  bg.addColorStop(0.55, sk.stops[1]);
  bg.addColorStop(1, sk.stops[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const g = sk.glow;
  const glow = ctx.createRadialGradient(W * g.x, H * g.y, 0, W * g.x, H * g.y, W * g.r);
  glow.addColorStop(0, `rgba(${g.color},${sk.stars ? 0.16 : 0.45})`);
  glow.addColorStop(1, `rgba(${g.color},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  if (sk.stars) {
    for (let i = 0; i < (W * H) / 9000; i++) {
      ctx.fillStyle = `rgba(230,236,245,${(0.15 + Math.random() * 0.55).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(Math.random() * W, Math.random() * H * 0.6, Math.random() * 1.1 + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (sk.disc) {
    const d = sk.disc;
    const r = Math.min(W, H) * d.r * 2;
    const halo = ctx.createRadialGradient(W * d.x, H * d.y, r * 0.8, W * d.x, H * d.y, r * 4);
    halo.addColorStop(0, `rgba(${d.color},0.35)`);
    halo.addColorStop(1, `rgba(${d.color},0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgb(${d.color})`;
    ctx.beginPath();
    ctx.arc(W * d.x, H * d.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (currentSeason() === 'rainy') {
    // rain clouds: a grey veil, heaviest at the top
    const veil = ctx.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, 'rgba(58,64,72,0.72)');
    veil.addColorStop(1, 'rgba(58,64,72,0.35)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);
  }
  // a faint grain so the dark does not band
  const img = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 3;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  return { c, ctx };
}

const letterSpacing = (ctx: CanvasRenderingContext2D, px: number) => ((ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`);

/**
 * The page behind the water, drawn as the tank's back wall so the water can
 * splash over it and bend it: the dark background with its soft top glow,
 * the small "OOPS · 404" line, the headline and the two lines under it.
 * Content px, `pr` pixels per px; `at` places a line at a fraction of the
 * page (by default, of the tank's height).
 */
export function drawPage(W: number, H: number, pr: number, unit: number, at: (f: number) => number = (f) => H * f) {
  const { eye, h1, sub1, sub2 } = pageWords();
  const { c, ctx } = backdrop(W, H, pr);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const u = unit;
  const spacing = (px: number) => letterSpacing(ctx, px);
  // the small spaced line above: canvas adds the spacing after every letter, so shift by half of one to stay centred
  ctx.fillStyle = sky().eye;
  ctx.font = `600 ${16 * u}px Inter`;
  const ls = 0.34 * 16 * u;
  spacing(ls);
  ctx.fillText(eye.toUpperCase(), W / 2 + ls / 2, at(0.158));
  // headline, an italic serif
  ctx.fillStyle = '#f4f5f6';
  ctx.font = `italic 400 ${100 * u}px 'Instrument Serif'`;
  spacing(-0.012 * 100 * u);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18 * u;
  ctx.fillText(h1, W / 2, at(0.282));
  ctx.shadowBlur = 0;
  // the two lines under it
  ctx.fillStyle = 'rgba(228,233,236,0.9)';
  ctx.font = `400 ${24 * u}px Inter`;
  spacing(-0.006 * 24 * u);
  ctx.fillText(sub1, W / 2, at(0.348));
  ctx.fillText(sub2, W / 2, at(0.392));
  return c;
}

/** a phone's top bar (content px): just the menu button, in the top right corner */
export const PHONE_BAR = { portrait: 52, landscape: 44 };

/**
 * A phone's page: the same words as a hero sized for the screen. The headline
 * takes most of the width; the block sits in the middle of the room between
 * `top` and `bottom` (content px from the top: under the bar, and clear of
 * the water's resting surface), shrinking only where that room is short.
 * Returns the canvas and where the words end, so the touch hint can sit
 * between them and the water.
 */
export function drawPhonePage(W: number, H: number, pr: number, top: number, bottom: number, waterTop?: number) {
  const { eye, h1, sub1, sub2 } = pageWords();
  const { c, ctx } = backdrop(W, H, pr, waterTop === undefined ? undefined : waterTop - Math.max(8, H * 0.012));
  const avail = Math.max(40, bottom - top);
  // ?titleAt=0.25: the words centred a quarter of the way across, so one page
  // spread over two screens keeps them off the gap between the screens
  const at = Number(new URLSearchParams(location.search).get('titleAt'));
  const cx = W * (at > 0 && at < 1 ? at : 0.5);
  const pad = Math.max(16, W * 0.06);
  const room = 2 * Math.min(cx, W - cx) - 2 * pad;
  const widthAt = (font: string, ls: number, text: string) => {
    ctx.font = font;
    letterSpacing(ctx, ls);
    return ctx.measureText(text).width;
  };
  const h1Font = (s: number) => `italic 400 ${s}px 'Instrument Serif'`;
  const subFont = (s: number) => `400 ${s}px Inter`;
  // the headline as wide as the screen allows (a little under 100 px tall at most)
  let hf = Math.min(96, room / (widthAt(h1Font(100), -1.2, h1) / 100));
  // the headline rendered in 3D for this sky (tools/blender/title.py), when it spells these words
  const pic = h1.trim().toLowerCase() === TITLE_WORDS ? titleImage() : null;
  const aspect = pic ? pic.naturalWidth / pic.naturalHeight : 1;
  let picW = 0;
  const theme = wordTheme();
  const one = `${sub1} ${sub2}`;
  let ef = 0;
  let sf = 0;
  let lines: string[] = [];
  let gapH = 0;
  let gapS = 0;
  let lineS = 0;
  let block = 0;
  for (let k = 0; k < 40; k++) {
    ef = Math.max(11, Math.min(14, hf * 0.165));
    sf = Math.max(13.5, Math.min(17, hf * 0.19));
    // one line when it fits (a phone on its side), else the page's own two
    lines = widthAt(subFont(sf), -0.006 * sf, one) <= room ? [one] : [sub1, sub2];
    const widest = Math.max(...lines.map((l) => widthAt(subFont(sf), -0.006 * sf, l)));
    if (widest > room) sf *= room / widest;
    picW = Math.min(room, hf * 7.8);
    gapH = pic ? ef * 0.4 + picW / aspect : hf * 0.98;
    gapS = pic ? sf * 1.6 : Math.max(sf * 2.1, hf * 0.44);
    lineS = sf * 1.5;
    block = ef * 0.75 + gapH + gapS + (lines.length - 1) * lineS + sf * 0.3;
    if (block <= avail || hf <= 34) break;
    hf *= 0.94;
  }
  const y0 = top + Math.max(0, avail - block) * 0.5 + ef * 0.75;
  // a soft shade behind the words only, so they read on a bright sky without dimming the rest of it
  ctx.save();
  ctx.translate(cx, y0 - ef * 0.75 + block / 2);
  ctx.scale(1, (1.5 * block) / room);
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, room * 0.6);
  // dark under light words, light under dark ones (the shade title.py counted on)
  const sh = theme?.scheme === 'dark' ? '255,255,255' : '4,12,26';
  shade.addColorStop(0, `rgba(${sh},${theme?.scheme === 'dark' ? 0.28 : 0.3})`);
  shade.addColorStop(1, `rgba(${sh},0)`);
  ctx.fillStyle = shade;
  ctx.fillRect(-room, -room, room * 2, room * 2);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // the small words in the headline's colour, with its glow so they read as clearly
  ctx.shadowColor = theme ? theme.halo : 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 0.6 * ef;
  ctx.fillStyle = theme ? theme.face : sky().eye;
  ctx.font = `600 ${ef}px Inter`;
  const ls = 0.34 * ef;
  letterSpacing(ctx, ls);
  ctx.fillText(eye.toUpperCase(), cx + ls / 2, y0);
  const y1 = y0 + gapH;
  // the rendered headline is not painted here: the tank shows it on its own, so it can float and shiver
  if (!pic) {
    ctx.fillStyle = theme ? theme.face : '#f4f5f6';
    ctx.font = h1Font(hf);
    letterSpacing(ctx, -0.012 * hf);
    ctx.shadowColor = theme ? theme.halo : 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 0.18 * hf;
    ctx.fillText(h1, cx, y1);
  }
  ctx.shadowBlur = 0.07 * hf;
  ctx.fillStyle = theme ? theme.face : 'rgba(236,240,243,0.95)';
  ctx.font = subFont(sf);
  letterSpacing(ctx, -0.006 * sf);
  let y = y1 + gapS;
  lines.forEach((l, i) => ctx.fillText(l, cx, (y = y1 + gapS + i * lineS)));
  ctx.shadowBlur = 0;
  const title = pic ? { img: pic, x: cx - picW / 2, y: y1 - picW / aspect, w: picW, h: picW / aspect } : null;
  return { canvas: c, wordsBottom: y + sf * 0.3, headline: hf, title };
}
