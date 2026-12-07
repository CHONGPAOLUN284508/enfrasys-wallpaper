import type { WindowManager } from '../engine/WindowManager';

/**
 * The window mirrored in the lake of the wallpaper: the bottom of the window
 * (the water and sand inside it) is copied each frame from the WebGL canvas,
 * flipped, broken into rows that the lake's ripples shift sideways, and
 * faded with distance. It follows the window as it moves and tilts.
 */
export class LakeReflection {
  private ctx: CanvasRenderingContext2D;
  private buf = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  /** how far down the lake the reflection reaches, stage px */
  depth = 260;
  /** the gap between the window's foot and its reflection */
  gap = 8;
  private q = 1;
  /** the most pixels per stage px it is drawn at (it is soft: a phone draws it at 1) */
  quality = 2;
  /** 0..1: in winter the window stands over snow, not water, and its reflection goes */
  fade = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    private gl: HTMLCanvasElement,
    private wm: WindowManager,
    private chromeH: number,
    private pr: number,
    private mute: () => HTMLElement | null,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.bctx = this.buf.getContext('2d')!;
  }

  update(time: number) {
    const wm = this.wm;
    const w = Math.round(wm.w);
    const ch = Math.max(1, wm.h - this.chromeH);
    const L = Math.min(this.depth, Math.round(ch));
    if (w < 10 || L < 10) return;
    if (this.fade <= 0.005) {
      this.canvas.style.opacity = '0';
      return;
    }
    // resolution: a reflection is soft, but keep it crisp near the window
    const q = Math.min(this.quality, this.pr);
    if (this.canvas.width !== Math.round(w * q) || this.canvas.height !== Math.round(L * q) || this.q !== q) {
      this.q = q;
      this.canvas.width = Math.round(w * q);
      this.canvas.height = Math.round(L * q);
      this.buf.width = this.canvas.width;
      this.buf.height = this.canvas.height;
    }
    const cw = this.canvas.width;
    const chh = this.canvas.height;
    // ---- the foot of the window, as it is drawn right now
    const b = this.bctx;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.clearRect(0, 0, cw, chh);
    b.save();
    // the window's rounded bottom corners
    const r = 24 * q;
    b.beginPath();
    b.moveTo(0, 0);
    b.lineTo(cw, 0);
    b.lineTo(cw, chh - r);
    b.arcTo(cw, chh, cw - r, chh, r);
    b.lineTo(r, chh);
    b.arcTo(0, chh, 0, chh - r, r);
    b.closePath();
    b.clip();
    b.drawImage(this.gl, 0, (ch - L) * this.pr, w * this.pr, L * this.pr, 0, 0, cw, chh);
    // the page's own control at the bottom right is a DOM element: paint
    // a likeness of it so the reflection is whole
    const m = this.mute();
    if (m) {
      const wr = wm.el.getBoundingClientRect();
      const mr = m.getBoundingClientRect();
      const k = wr.width ? w / wr.width : 1;
      const mx = (mr.left - wr.left) * k * q;
      const my = (mr.top - wr.top) * k * q - (wm.h - L) * q;
      const mw = mr.width * k * q;
      const mh = mr.height * k * q;
      if (my < chh && my + mh > 0) {
        b.fillStyle = 'rgba(30,38,40,0.75)';
        b.beginPath();
        b.roundRect(mx, my, mw, mh, mh / 2);
        b.fill();
        b.fillStyle = 'rgba(240,243,244,0.85)';
        b.font = `500 ${mh * 0.36}px Inter, sans-serif`;
        b.textBaseline = 'middle';
        b.fillText(m.textContent ?? '', mx + mh * 0.95, my + mh / 2);
      }
    }
    b.restore();

    // ---- flipped onto the lake, row by row, each row shifted by ripples
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, cw, chh);
    const rowH = Math.max(1, Math.round(1.5 * q));
    for (let y = 0; y < chh; y += rowH) {
      const d = y / chh; // 0 at the foot of the window, 1 far down the lake
      // long swells and short wavelets, both growing with distance
      const s =
        Math.sin(y * 0.055 / q + time * 1.1) * (0.8 + 7 * d) +
        Math.sin(y * 0.19 / q - time * 2.3 + 1.7) * (0.3 + 2.6 * d) +
        Math.sin(y * 0.013 / q + time * 0.4) * 3 * d;
      // the image also stretches a little downward, as reflections on
      // moving water do
      const sy = chh - 1 - y * (0.92 + 0.08 * (1 - d));
      c.drawImage(this.buf, 0, Math.max(0, sy - rowH), cw, rowH, s * q, y, cw, rowH);
    }
    // ---- fade with distance and darken: water returns only part of the light
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 0, 0, chh);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.18, 'rgba(0,0,0,0.42)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, cw, chh);
    // fine horizontal glints of the lake catching the sky between ripples
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 26; i++) {
      const yy = ((i * 37.3 + time * 9) % chh + chh) % chh;
      const x0 = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      c.fillStyle = `rgba(255,236,220,${0.06 + 0.06 * Math.sin(time * 1.3 + i)})`;
      c.fillRect(x0 * cw * 0.8, yy, cw * (0.08 + 0.12 * ((i * 7) % 5) / 5), Math.max(1, q * 0.8));
    }
    c.globalCompositeOperation = 'source-over';

    // ---- place it under the window, mirrored about the window's foot
    const st = this.canvas.style;
    const top = wm.y + wm.h + this.gap;
    st.width = `${w}px`;
    st.height = `${L}px`;
    // the mirror image turns the other way, about its own (mirrored) centre
    st.transformOrigin = `${w / 2}px ${wm.h / 2}px`;
    st.transform = `translate3d(${wm.x}px, ${top}px, 0) rotate(${-wm.angle}rad) scale(${wm.animScale})`;
    st.opacity = String(wm.animOpacity * this.fade);
  }
}
