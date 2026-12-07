import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Glyph } from '../ui/icons';

export interface SankControls {
  sound: boolean;
  tilt: boolean;
  level: number;
  gravity: number;
}

/** what the panel shows of the Winter Edition */
export interface WinterControls {
  on: boolean;
  /** the freeze the water is heading for, and where it is, 0..1 */
  target: number;
  freeze: number;
  phase: string;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * A displacement map for a rounded slab of glass. Near the rim the backdrop
 * is drawn in from further inside, the way a convex edge bends light; the
 * middle stays clear. R and G hold the x and y shift (0.5 = none).
 */
function rimMap(w: number, h: number, r: number, bezel: number): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d8 = img.data;
  const hw = w / 2;
  const hh = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw;
      const py = y + 0.5 - hh;
      const qx = Math.abs(px) - (hw - r);
      const qy = Math.abs(py) - (hh - r);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const inside = -(Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r);
      // outward normal of the rounded rectangle
      let nx: number;
      let ny: number;
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(ox, oy) || 1;
        nx = (ox / l) * Math.sign(px);
        ny = (oy / l) * Math.sign(py);
      } else if (qx > qy) {
        nx = Math.sign(px);
        ny = 0;
      } else {
        nx = 0;
        ny = Math.sign(py);
      }
      // strongest right at the rim, gone a bezel's width in
      const t = clamp(1 - inside / bezel, 0, 1);
      const m = t * t * (1.6 - 0.6 * t);
      const i = (y * w + x) * 4;
      d8[i] = 128 - nx * m * 127;
      d8[i + 1] = 128 - ny * m * 127;
      d8[i + 2] = 128;
      d8[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** keep the panel on the screen: clear of the menu bar and the Dock (on a phone, of what `phone` keeps free) */
function clampY(y: number, stageH: number, h: number, phone: { top: number; bottom: number } | null | undefined) {
  if (phone) return Math.max(phone.top, Math.min(y, stageH - h - phone.bottom));
  return Math.max(40, Math.min(y, stageH - h - 92));
}

const SUPPORTS_URL =
  typeof CSS !== 'undefined' &&
  (CSS.supports('backdrop-filter', 'url(#lg-rim) blur(2px)') || CSS.supports('-webkit-backdrop-filter', 'url(#lg-rim) blur(2px)'));

export function GlassPanel({
  c,
  set,
  act,
  winter,
  setFreeze,
  stage,
  startMin = false,
  phone = null,
  touch = false,
}: {
  c: SankControls;
  set: (p: Partial<SankControls>) => void;
  act: (a: string) => void;
  winter: WinterControls;
  setFreeze: (p: number) => void;
  /** stage size and the CSS scale it is shown at */
  stage: () => { w: number; h: number; scale: number };
  startMin?: boolean;
  /** a touch screen (a phone or a tablet): the panel sits in the bottom-left corner, between `top` and `bottom` (stage px kept free), and scrolls when open */
  phone?: { top: number; bottom: number } | null;
  /** a touch screen: the hints speak of taps, not clicks and keys */
  touch?: boolean;
}) {
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const ref = useRef<HTMLDivElement>(null);
  const [min, setMin] = useState(startMin);
  // until the panel is moved or toggled by hand, it follows the screen:
  // centred on the left, open on wide screens
  const touched = useRef({ moved: false, toggled: false });
  useEffect(() => {
    if (!touched.current.toggled) setMin(startMin);
  }, [startMin]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [map, setMap] = useState('');
  const pos = useRef({ x: 18, y: -1 });
  const qx = useRef<gsap.QuickToFunc | null>(null);
  const qy = useRef<gsap.QuickToFunc | null>(null);

  // follow the panel's size: the rim map is drawn for it
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!SUPPORTS_URL || size.w < 10 || size.h < 10) return;
    setMap(rimMap(size.w, size.h, 22, 18));
  }, [size.w, size.h]);

  // place it on the left, vertically centred, and keep it on the screen
  useLayoutEffect(() => {
    const el = ref.current!;
    qx.current = gsap.quickTo(el, 'x', { duration: 0.32, ease: 'power3.out' });
    qy.current = gsap.quickTo(el, 'y', { duration: 0.32, ease: 'power3.out' });
    const st = stage();
    if (pos.current.y < 0) pos.current.y = Math.round((st.h - el.offsetHeight) / 2);
    gsap.set(el, { x: pos.current.x, y: pos.current.y });
  }, [stage]);
  useEffect(() => {
    const el = ref.current!;
    const place = () => {
      const st = stage();
      const ph = phoneRef.current;
      if (!touched.current.moved) pos.current = ph ? { x: 8, y: st.h - el.offsetHeight - ph.bottom } : { x: 18, y: Math.round((st.h - el.offsetHeight) / 2) };
      const x = clamp(pos.current.x, 6, st.w - el.offsetWidth - 6);
      const y = clampY(pos.current.y, st.h, el.offsetHeight, ph);
      pos.current = { x, y };
      qx.current?.(x);
      qy.current?.(y);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [size.w, size.h, stage, phone?.bottom]);
  useEffect(() => {
    const el = ref.current!;
    const st = stage();
    const x = clamp(pos.current.x, 6, st.w - el.offsetWidth - 6);
    const y = clampY(pos.current.y, st.h, el.offsetHeight, phoneRef.current);
    if (x !== pos.current.x || y !== pos.current.y) {
      pos.current = { x, y };
      qx.current?.(x);
      qy.current?.(y);
    }
  }, [size.w, size.h, stage, phone?.bottom]);

  // drag anywhere but on a control; the glass swells a little while held
  useEffect(() => {
    const el = ref.current!;
    let drag: { sx: number; sy: number; x0: number; y0: number; id: number; lx: number; lt: number; vx: number; touch: boolean; moved: boolean } | null = null;
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('button, input, label')) return;
      // on a phone the open panel scrolls under a finger: it is moved by its title
      if (phoneRef.current && !el.classList.contains('min') && !t.closest('.lg-head')) return;
      if (drag) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const touch = e.pointerType !== 'mouse';
      drag = { sx: e.clientX, sy: e.clientY, x0: pos.current.x, y0: pos.current.y, id: e.pointerId, lx: e.clientX, lt: performance.now(), vx: 0, touch, moved: !touch };
      // a finger may only be tapping the pill open: it has moved the panel once it travels
      if (!touch) touched.current.moved = true;
      el.classList.add('held');
      gsap.to(el, { scale: 1.035, duration: 0.35, ease: 'power3.out', overwrite: 'auto' });
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
        drag.moved = true;
        touched.current.moved = true;
      }
      const st = stage();
      const k = st.scale || 1;
      const x = clamp(drag.x0 + (e.clientX - drag.sx) / k, 6, st.w - el.offsetWidth - 6);
      const y = clampY(drag.y0 + (e.clientY - drag.sy) / k, st.h, el.offsetHeight, phoneRef.current);
      pos.current = { x, y };
      qx.current?.(x);
      qy.current?.(y);
      // lean into the motion, like a drop of glass being pulled
      const now = performance.now();
      const dt = Math.max(1, now - drag.lt);
      drag.vx += ((e.clientX - drag.lx) / dt - drag.vx) * 0.3;
      drag.lx = e.clientX;
      drag.lt = now;
      gsap.to(el, { rotation: clamp(drag.vx * 2.2, -5, 5), duration: 0.3, ease: 'power2.out', overwrite: 'auto' });
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const tap = drag.touch && !drag.moved && e.type === 'pointerup';
      drag = null;
      el.classList.remove('held');
      // a tap on the pill opens it (a mouse still uses the chevron, as before)
      if (tap && el.classList.contains('min')) {
        touched.current.toggled = true;
        setMin(false);
      }
      gsap.to(el, { scale: 1, rotation: 0, duration: 0.7, ease: 'elastic.out(1, 0.55)', overwrite: 'auto' });
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [stage]);

  const S = 30;
  return (
    <>
      {map && (
        <svg className="lg-defs" width="0" height="0" aria-hidden="true">
          <filter
            id="lg-rim"
            x="0"
            y="0"
            width={size.w}
            height={size.h}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage href={map} x="0" y="0" width={size.w} height={size.h} preserveAspectRatio="none" result="map" />
            {/* each colour bends a little differently at the rim */}
            <feDisplacementMap in="SourceGraphic" in2="map" scale={S} xChannelSelector="R" yChannelSelector="G" result="dr" />
            <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={S * 0.9} xChannelSelector="R" yChannelSelector="G" result="dg" />
            <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={S * 0.8} xChannelSelector="R" yChannelSelector="G" result="db" />
            <feColorMatrix in="db" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
            <feBlend in="r" in2="g" mode="screen" result="rg" />
            <feBlend in="rg" in2="b" mode="screen" />
          </filter>
        </svg>
      )}
      <div
        ref={ref}
        className={`lg${map ? ' lg-url' : ''}${min ? ' min' : ''}${phone ? ' phone' : ''}`}
        role="group"
        aria-label="Aqua controls"
        style={phone ? ({ ['--lg-max' as string]: `${Math.max(160, stage().h - phone.top - phone.bottom)}px` } as React.CSSProperties) : undefined}
      >
        <div className="lg-head">
          <span className="lg-grip" aria-hidden="true" />
          <span className="lg-title">Aqua controls</span>
          <button
            aria-label={min ? 'Expand' : 'Collapse'}
            onClick={() => {
              touched.current.toggled = true;
              setMin(!min);
            }} style={{ transform: min ? 'rotate(-90deg)' : 'none' }}>
            <Glyph name="chevron" size={14} />
          </button>
        </div>
        <div className="lg-grid">
          <button className="lg-b" onClick={() => act('wave')}>
            <Glyph name="waves" />
            Send a wave
          </button>
          <button className="lg-b" onClick={() => act('shake')}>
            <Glyph name="shake" />
            Shake window
          </button>
          <button className={`lg-b${c.tilt ? ' on' : ''}`} onClick={() => set({ tilt: !c.tilt })} aria-pressed={c.tilt}>
            <Glyph name="tilt" />
            Tilt mode
          </button>
          <button className="lg-b" onClick={() => act('toss')}>
            <Glyph name="cube" />
            Toss a digit
          </button>
          <button className="lg-b" onClick={() => act('bubbles')}>
            <Glyph name="drop" />
            Bubbles
          </button>
          <button className={`lg-b${c.sound ? ' on' : ''}`} onClick={() => set({ sound: !c.sound })} aria-pressed={c.sound}>
            <Glyph name={c.sound ? 'volume' : 'mute'} />
            Sound {c.sound ? 'on' : 'off'}
          </button>
          <div className="lg-s">
            <label>
              <span>Water level</span>
              <span>{Math.round(c.level * 100)}%</span>
            </label>
            <input
              type="range"
              min={18}
              max={50}
              value={Math.round(c.level * 100)}
              style={{ ['--v' as string]: `${((c.level * 100 - 18) / 32) * 100}%` }}
              onChange={(e) => set({ level: +e.target.value / 100 })}
            />
          </div>
          <div className="lg-s">
            <label>
              <span>Gravity</span>
              <span>{c.gravity.toFixed(1)}×</span>
            </label>
            <input
              type="range"
              min={30}
              max={200}
              value={Math.round(c.gravity * 100)}
              style={{ ['--v' as string]: `${((c.gravity * 100 - 30) / 170) * 100}%` }}
              onChange={(e) => set({ gravity: +e.target.value / 100 })}
            />
          </div>
          <button className="lg-b" onClick={() => act('reset')}>
            <Glyph name="reset" />
            Reset
          </button>
          <button className="lg-b" onClick={() => act('fullscreen')}>
            <Glyph name="expand" />
            Fullscreen
          </button>
          <div className="lg-sec">Winter Edition</div>
          <button className={`lg-b${winter.on ? ' on' : ''}`} onClick={() => act('winter')} aria-pressed={winter.on}>
            <Glyph name="snow" />
            Winter {winter.on ? 'on' : 'off'}
          </button>
          <button className="lg-b" onClick={() => act('thaw')} disabled={!winter.on || winter.phase === 'thawing'}>
            <Glyph name="thaw" />
            Thaw
          </button>
          <div className="lg-s">
            <label>
              <span>Freeze</span>
              <span>{winter.phase === 'thawing' ? 'thawing' : winter.phase === 'breaking' ? 'breaking' : `${Math.round(winter.freeze * 100)}%`}</span>
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(winter.target * 100)}
              style={{ ['--v' as string]: `${winter.target * 100}%` }}
              onChange={(e) => setFreeze(+e.target.value / 100)}
              aria-label="How far the water is frozen"
            />
          </div>
        </div>
        {touch ? (
          <div className="lg-keys">
            Drag the window by its toolbar · Tilt mode turns it instead · grab a digit and flick it to throw it{winter.on ? ' · tap the ice, or shake the window, to crack it' : ''}
          </div>
        ) : (
          <div className="lg-keys">Drag this panel anywhere · ⌥ drag the title bar to tilt · grab a digit to throw it{winter.on ? ' · shake the window to crack the ice' : ''}</div>
        )}
      </div>
    </>
  );
}
