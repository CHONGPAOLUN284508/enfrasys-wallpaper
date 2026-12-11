import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { WindowManager } from '../engine/WindowManager';
import { BodyWorld } from '../engine/physics/Bodies';
import { fontsReady } from '../styles/fonts';
import { Glyph } from '../ui/icons';
import { wallpaperUrl } from '../art/art';
import { SankEngine, pageUnit, type PhoneProfile } from './SankEngine';
import { SoftWater } from './SoftWater';
import { GlassPanel, type SankControls, type WinterControls } from './GlassPanel';
import { LakeReflection } from './lake';
import { MacDesktopIcons, MacDock, MacMenuBar, SafariToolbar } from './MacDesktop';
import { WinterMode, type WinterState } from './winter/Winter';
import { Weather } from './Weather';
import { currentSeason, currentTime, onSkyLoaded, scene, setScene, type Scene } from './ambience';
import { PhoneMenu, type PhoneMenuApi } from './PhoneMenu';
import { PhoneMotion, type MotionState } from './PhoneMotion';
import winterWallpaperUrl from '../assets/wallpaper-winter.jpg';

const params = new URLSearchParams(location.search);
const MUTE = params.has('mute');
const LAYOUT = params.get('layout');
const PR = params.get('pr') ? Number(params.get('pr')) : undefined;
const FIXED: Record<string, [number, number]> = { '16x9': [1920, 1080], '9x16': [1080, 1920], '1x1': [1080, 1080] };
// ?winter turns the Winter Edition on at load; ?winter=frozen starts it frozen solid
const WINTER = params.get('winter');
// the Safari toolbar: one row, as in Safari 26/27 with a single tab
const CHROME_H = 60;
const DOCK_H = 84;

// A phone: a phone-sized screen with no fixed film layout (?phone / ?phone=0 force it on or off).
// Decided once, at load: turning the phone keeps it a phone.
const SCREEN_SHORT = Math.min(screen.width || innerWidth, screen.height || innerHeight);
const PHONE = !LAYOUT && (params.has('phone') ? params.get('phone') !== '0' : SCREEN_SHORT < 600 && Math.min(innerWidth, innerHeight) < 600);
/** as a wallpaper (Lively) the page covers the whole screen, the taskbar's strip too: that strip is kept clear
 *  (a window taller than the screen's work area; ?bottom=px sets it by hand, 0 turns it off) */
const TASKBAR = params.has('bottom')
  ? Math.max(0, Number(params.get('bottom')) || 0)
  : innerHeight > screen.availHeight + 8
    ? Math.min(140, Math.max(0, screen.height - screen.availHeight - ((screen as Screen & { availTop?: number }).availTop ?? 0)))
    : 0;
document.documentElement.style.setProperty('--taskbar', TASKBAR + 'px');
/** on a phone everything in the tank is sized from the screen's short side (see PhoneProfile) */
const PHONE_PROFILE: PhoneProfile | null = PHONE ? { unit: Math.max(0.25, Math.min(0.42, (Math.min(SCREEN_SHORT, innerWidth, innerHeight) - 102) / 868)), gap: TASKBAR } : null;
// a finger, not a cursor: the hints say tap instead of click and shake
const TOUCH = PHONE || matchMedia('(pointer: coarse)').matches;
// a phone shows the page itself, edge to edge: no desktop, window frame or toolbar
const CHROME = PHONE ? 0 : CHROME_H;

/** the screen's safe area (a notch, a status bar or the home indicator over the page), CSS px */
function safeArea() {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(el);
  const cs = getComputedStyle(el);
  const r = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  el.remove();
  return r;
}

function stageSize() {
  const fixed = LAYOUT ? FIXED[LAYOUT] : null;
  if (fixed) return { w: fixed[0], h: fixed[1], scale: Math.min(innerWidth / fixed[0], innerHeight / fixed[1]), fixed: true };
  return { w: innerWidth, h: innerHeight, scale: 1, fixed: false };
}

/**
 * Where things go on a phone. Upright: a short Dock at the foot, the control
 * panel's pill just above it, and the window filling the rest. On its side:
 * no Dock (it hides, as an auto-hiding macOS Dock does) and the window takes
 * the whole screen under the menu bar, with the pill over its corner.
 */
function phoneLayout(w: number, h: number) {
  const portrait = h >= w;
  const dockSize = Math.round(Math.max(34, Math.min(44, (w - 60) / 7 - 5)));
  return {
    portrait,
    dockSize,
    /** the Dock's height and its gap to the screen's foot */
    dockH: portrait ? dockSize + 26 : 0,
    /** the band kept free for the panel's pill, above the Dock */
    pillH: portrait ? 46 : 0,
    side: portrait ? 8 : 16,
  };
}

function Icon({ d, size = 18, fill = false }: { d: string; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** the TideLab mark: three swells, the top one boldest */
function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="lv-a" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7af2df" />
          <stop offset="1" stopColor="#4cc6f0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#lv-a)" strokeLinecap="round">
        <path d="M3 11.5c3.3-3.4 6.7-3.4 10 0s6.7 3.4 10 0c2-2 4-2.6 6-1.6" strokeWidth="3.4" />
        <path d="M3 18.5c3.3-3.4 6.7-3.4 10 0s6.7 3.4 10 0c2-2 4-2.6 6-1.6" strokeWidth="2.7" opacity=".78" />
        <path d="M7 25c2.6-2.6 5.4-2.6 8 0s5.4 2.6 8 0" strokeWidth="2.1" opacity=".55" />
      </g>
    </svg>
  );
}

declare global {
  interface Window {
    sank: unknown;
  }
}

export function SankApp() {
  const stageRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const weatherRef = useRef<HTMLCanvasElement>(null);
  const weatherObj = useRef<Weather | null>(null);
  const [sceneState, setSceneState] = useState<Scene>({ ...scene });
  const lakeRef = useRef<HTMLCanvasElement>(null);
  const winterWallRef = useRef<HTMLDivElement>(null);
  const snowBackRef = useRef<HTMLCanvasElement>(null);
  const snowFrontRef = useRef<HTMLCanvasElement>(null);
  const frostRef = useRef<HTMLCanvasElement>(null);
  const hazeRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<PhoneMenuApi | null>(null);
  const motionRef = useRef<PhoneMotion | null>(null);
  const [motionState, setMotionState] = useState<MotionState>('unavailable');
  const engineRef = useRef<SankEngine | null>(null);
  const winterRef = useRef<WinterMode | null>(null);
  const wmRef = useRef<WindowManager | null>(null);
  const [stage] = useState(stageSize);
  // the stage's shape follows the viewport (the folders need a wide screen)
  const [shape, setShape] = useState(() => ({ w: stage.w, h: stage.h }));
  const aspect = shape.w / Math.max(1, shape.h);
  const phone = PHONE ? phoneLayout(shape.w, shape.h) : null;
  // the Dock's icons shrink so it always fits the screen (17 tiles + gaps)
  const dockSize = phone ? phone.dockSize : Math.round(Math.max(30, Math.min(aspect >= 1.25 ? 58 : 46, (shape.w - 70) / 17 - 5)));
  // the desktop's folders and the page's links need a wide screen (and a phone has no room for them)
  const wide = aspect >= 1.25 && !PHONE;
  const [muted, setMuted] = useState(MUTE);
  const [wst, setWst] = useState<WinterControls>({ on: false, target: 0, freeze: 0, phase: 'off' });

  useEffect(() => {
    let disposed = false;
    let weather: Weather | null = null;
    let skyTimer: ReturnType<typeof setInterval> | undefined;
    const stageEl = stageRef.current!;
    const win = winRef.current!;
    const content = contentRef.current!;
    const wm = new WindowManager(win, stageEl);
    wmRef.current = wm;
    wm.chromeH = CHROME;
    wm.phone = PHONE;
    let st = stageSize();
    let safe = { t: 0, r: 0, b: 0, l: 0 };
    const fit = () => {
      st = stageSize();
      stageEl.style.width = `${st.w}px`;
      stageEl.style.height = `${st.h}px`;
      stageEl.style.transform = st.fixed
        ? `translate(${(innerWidth - st.w * st.scale) / 2}px, ${(innerHeight - st.h * st.scale) / 2}px) scale(${st.scale})`
        : 'none';
      if (PHONE) {
        // the page is the screen: no menu bar, Dock or margins around it
        wm.topInset = 0;
        wm.inset = { l: 0, r: 0, t: 0, b: 0 };
        wm.setStage(st.w, st.h, st.scale, 0);
        safe = safeArea();
        if (engineRef.current) engineRef.current.safeTop = safe.t;
      } else wm.setStage(st.w, st.h, st.scale, DOCK_H);
    };
    fit();
    const sizeContent = () => {
      const W = wm.contentW;
      const H = Math.max(1, wm.h - wm.chromeH);
      content.style.height = `${H}px`;
      content.style.setProperty('--u', String(pageUnit(W, H, PHONE_PROFILE)));
    };
    wm.onChange = sizeContent;
    wm.place(wm.defaultRect());
    const onResize = () => {
      fit();
      setShape({ w: st.w, h: st.h });
      if (wm.state === 'normal' && !st.fixed) wm.place(wm.defaultRect());
      else if (wm.state === 'maximized' && PHONE) {
        // a phone turned with the window zoomed: it fills the new screen
        const wa = wm.workArea;
        wm.normalRect = wm.defaultRect();
        wm.place({ x: wa.x + 6, y: wa.y + 6, w: wa.w - 12, h: wa.h - 10 });
      }
      // a phone that turns puts its window in a new place: that is not a shake
      if (PHONE) wm.resetMotion();
    };
    window.addEventListener('resize', onResize);

    (async () => {
      await fontsReady();
      await BodyWorld.init();
      // a browser pane can open before it has a size: wait for a real window
      while (!disposed && (wm.contentW < 40 || wm.contentH < 40)) {
        await new Promise((r) => setTimeout(r, 100));
        onResize();
      }
      if (disposed) return;
      // a phone can turn: the tank may grow to the screen's long side either way
      const long = Math.max(innerWidth, innerHeight, screen.width || 0, screen.height || 0);
      const maxW = st.fixed ? st.w : PHONE ? long : Math.max(innerWidth, screen.availWidth || 0);
      const maxH = st.fixed ? st.h : PHONE ? long : Math.max(innerHeight, screen.availHeight || 0);
      const engine = new SankEngine(wm, content, canvasRef.current!, maxW, maxH, MUTE, PR, PHONE_PROFILE);
      engineRef.current = engine;
      engine.safeTop = safe.t;
      // the sound starts on the first click or key press (or, with ?mute,
      // only when the sound button is pressed)
      engine.onGrab = (on) => content.classList.toggle('grabbing', on);
      await engine.build();
      if (disposed) return;
      // the window mirrored in the lake below it (a phone has no desktop, so no lake)
      const lake = PHONE ? null : new LakeReflection(lakeRef.current!, canvasRef.current!, wm, CHROME_H, engine.renderer.pr, () => content.querySelector('.lv-mute'));
      if (lake) {
        // an explicit ?pr= draws the reflection at it too
        if (engine.prOverride) lake.quality = engine.prOverride;
        engine.onRendered = (t) => lake.update(t);
      }
      // the Winter Edition: off until it is switched on
      const winter = new WinterMode(engine, {
        wall: winterWallRef.current!,
        wallpaper: PHONE ? '' : winterWallpaperUrl,
        snowBack: snowBackRef.current!,
        snowFront: snowFrontRef.current!,
        frost: frostRef.current!,
        haze: hazeRef.current!,
        hint: hintRef.current!,
        dock: () => stageEl.querySelector<HTMLElement>('.mac-dock'),
        chromeH: CHROME,
        lake: lake ?? { fade: 1 },
      });
      if (PHONE) {
        // a phone's own shake is a small motion next to a mouse dragging a window
        winter.shakeGain = 2.4;
        winter.frost.lineScale = 0.62;
        // a tap knocks harder (fast taps harder still): the ice breaks without motion too
        winter.tapGain = 2.5;
        // the page fills the screen: snow falls over it, but there is no window edge to settle on
        winter.snow.windowEdges = false;
        // the phone is the window: its motion moves the water and strains the ice
        const motion = new PhoneMotion(wm, engine.g);
        motion.onChange = setMotionState;
        motionRef.current = motion;
        setMotionState(motion.state);
      }
      winter.onChange = (s: WinterState) => setWst({ on: s.active && s.phase !== 'thawing', target: s.target, freeze: s.freeze, phase: s.phase });
      engine.winter = winter;
      winterRef.current = winter;
      engine.start();
      if (WINTER === 'frozen') {
        // frozen solid at once: freeze a calm tank, not the first slosh
        engine.reset();
        void winter.start({ frozen: true });
      } else if (WINTER !== null || currentSeason() === 'winter') void winter.start();
      // the season's weather, and the sky redrawn when the time of day turns
      weather = new Weather(weatherRef.current!, engine, currentSeason());
      weatherObj.current = weather;
      // the rendered sky arrives after the first frame: redraw the page with it
      onSkyLoaded(() => engine.refreshPage());
      let time = currentTime();
      skyTimer = setInterval(() => {
        if (currentTime() === time) return;
        time = currentTime();
        engine.refreshPage();
      }, 60_000);
      window.sank = {
        engine,
        wm,
        state: () => engine.debugState(),
        audioSelfTest: () => SoftWater.selfTest(),
        weather,
        winter: {
          mode: winter,
          /** turn the desktop to winter and freeze the water (frozen: at once); resolves when the wallpaper is ready */
          start: (o?: { frozen?: boolean }) => winter.start(o),
          /** melt the ice and bring the aquarium back (instant: at once) */
          thaw: (o?: { instant?: boolean }) => winter.thaw(o),
          /** move the freeze front to p, 0..1 (instant: at once) */
          setFreeze: (p: number, o?: { instant?: boolean }) => winter.setFreeze(p, o),
          /** knock on the ice at content px (x, y up from the bottom) */
          crack: (x: number, y: number, strength?: number) => winter.crack(x, y, strength),
          /** the panel's Shake window (on a phone: a shake of the phone, see sank.motion.shake) */
          shakeWindow: () => (motionRef.current ? motionRef.current.shake() : nopeRef.current()),
          ready: () => winter.loadWallpaper(),
          state: () => winter.state(),
          get freeze() {
            return winter.freeze;
          },
          get phase() {
            return winter.phase;
          },
          get stress() {
            return winter.stress;
          },
          get active() {
            return winter.active;
          },
        },
        /**
         * a phone's own motion: shake(seconds, strength in m/s²) plays a shake
         * on the engine clock; feel(x, y) is one devicemotion reading (m/s²,
         * device axes); request() asks iOS from a tap. Desktop: null.
         */
        motion: motionRef.current
          ? {
              shake: (seconds?: number, strength?: number) => motionRef.current?.shake(seconds, strength),
              feel: (x: number, y: number) => motionRef.current?.feel(x, y),
              request: () => motionRef.current?.request(),
              get state() {
                return motionRef.current?.state;
              },
            }
          : null,
        /** a phone's menu (the button at the top right of the page; desktop has none, so these do nothing there) */
        menu: {
          open: () => menuRef.current?.open(),
          close: () => menuRef.current?.close(),
          toggle: () => menuRef.current?.toggle(),
          get isOpen() {
            return !!menuRef.current?.isOpen;
          },
          get progress() {
            return menuRef.current?.progress ?? 0;
          },
        },
      };
    })();
    return () => {
      disposed = true;
      weather?.dispose();
      clearInterval(skyTimer);
      window.removeEventListener('resize', onResize);
      engineRef.current?.stop();
      motionRef.current?.dispose();
    };
  }, []);

  // drag the window by its tab strip and toolbar; ⌥ tilts it. One pointer
  // at a time: a mouse, or the first finger down (a second finger is ignored)
  useEffect(() => {
    const win = winRef.current!;
    const bars = Array.from(win.querySelectorAll<HTMLElement>('.lv-drag'));
    let dragId = -1;
    // a finger: the drag starts once it moves (so a tap, or a double tap that
    // zooms the window, does not first pull a zoomed window back to its size)
    let pending: { x: number; y: number; tilt: boolean } | null = null;
    let lastTap = { t: -1e9, x: 0, y: 0 };
    let tapZoomAt = -1e9;
    // the engine's clock, so a capture that steps it sees a double tap as one
    const now = () => engineRef.current?.clockNow() ?? performance.now();
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('button') || t.closest('[data-nodrag]')) return;
      if (dragId !== -1) return;
      engineRef.current?.audio.unlock();
      const wm = wmRef.current;
      if (!wm) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragId = e.pointerId;
      const tilt = e.altKey || wm.tiltMode;
      if (e.pointerType === 'mouse') {
        wm.beginDrag(e.clientX, e.clientY, tilt);
        return;
      }
      // a double tap on the toolbar zooms the window, as a double click does
      const tn = now();
      if (tn - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap.t = -1e9;
        tapZoomAt = tn;
        dragId = -1;
        wm.toggleMaximize();
        return;
      }
      lastTap = { t: tn, x: e.clientX, y: e.clientY };
      pending = { x: e.clientX, y: e.clientY, tilt };
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== dragId) return;
      const wm = wmRef.current;
      if (!wm) return;
      if (pending) {
        if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 6) return;
        wm.beginDrag(pending.x, pending.y, pending.tilt);
        pending = null;
      }
      wm.moveDrag(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== dragId) return;
      dragId = -1;
      pending = null;
      wmRef.current?.endDrag();
    };
    const dbl = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button')) return;
      // a browser may follow a double tap with a dblclick: it was handled
      if (now() - tapZoomAt < 800) return;
      wmRef.current?.toggleMaximize();
    };
    for (const el of bars) {
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('dblclick', dbl);
    }
    // the water and the pieces in it: a mouse, or one finger at a time
    const content = contentRef.current!;
    let activeId = -1;
    const cdown = (e: PointerEvent) => {
      // the page's own buttons and links, and a phone's open menu and the dimmed page under it
      if ((e.target as HTMLElement).closest('button, a, .lv-menu, .lv-scrim')) return;
      if (activeId !== -1 && e.pointerId !== activeId) return;
      if (engineRef.current?.pointerDown(e.clientX, e.clientY)) {
        activeId = e.pointerId;
        content.setPointerCapture(e.pointerId);
      }
    };
    const cmove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      // a mouse stirs the water as it passes; a finger only while it is the one in play
      if (activeId !== -1 ? e.pointerId !== activeId : e.pointerType !== 'mouse') return;
      eng.pointerMove(e.clientX, e.clientY);
      if (!eng.grab && e.pointerType === 'mouse') content.classList.toggle('grab', eng.isOverDigit(e.clientX, e.clientY));
    };
    const cup = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = -1;
      engineRef.current?.pointerUp();
    };
    const cleave = () => {
      if (engineRef.current) engineRef.current.pointer.inside = false;
    };
    content.addEventListener('pointerdown', cdown);
    content.addEventListener('pointermove', cmove);
    content.addEventListener('pointerup', cup);
    content.addEventListener('pointercancel', cup);
    content.addEventListener('pointerleave', cleave);
    const unlock = () => engineRef.current?.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // iOS lets the sound start only at the end of a touch
    window.addEventListener('touchend', unlock);
    // a long press must not open a menu over the water
    const noMenu = (e: Event) => {
      if (PHONE || TOUCH) e.preventDefault();
    };
    window.addEventListener('contextmenu', noMenu);
    // iOS lets a page feel the phone move only after asking from a tap: the
    // first tap on the page asks (the menu's Shake asks too)
    const askMotion = (e: Event) => {
      const m = motionRef.current;
      if (!m || m.state !== 'ask') return;
      if ((e.target as HTMLElement).closest('.lv-nav, .lv-menu, .lv-scrim')) return;
      void m.request();
    };
    content.addEventListener('touchend', askMotion);
    return () => {
      content.removeEventListener('touchend', askMotion);
      for (const el of bars) {
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.removeEventListener('dblclick', dbl);
      }
      content.removeEventListener('pointerdown', cdown);
      content.removeEventListener('pointermove', cmove);
      content.removeEventListener('pointerup', cup);
      content.removeEventListener('pointercancel', cup);
      content.removeEventListener('pointerleave', cleave);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('contextmenu', noMenu);
    };
  }, []);

  /** close and minimize have nowhere to go here: the window shakes its head (and the water with it) */
  const nope = useCallback(() => {
    const wm = wmRef.current;
    if (!wm) return;
    const x0 = wm.x;
    const tl = gsap.timeline();
    [70, -70, 55, -45, 30, -15, 0].forEach((a, i) => tl.to(wm, { x: x0 + a, duration: i === 0 ? 0.08 : 0.11, ease: 'sine.inOut', onUpdate: () => wm.apply() }));
    wm.setTimeline(tl);
  }, []);
  const nopeRef = useRef(nope);
  nopeRef.current = nope;

  const toggleMute = useCallback(() => {
    const e = engineRef.current;
    setMuted((m) => {
      const n = !m;
      if (e) e.audio.setMuted(n);
      return n;
    });
  }, []);

  // ---------------------------------------------------------------- controls
  const [ctl, setCtl] = useState<Omit<SankControls, 'sound'>>({ tilt: false, level: 0.36, gravity: 1 });
  const setControls = useCallback(
    (p: Partial<SankControls>) => {
      if (p.sound !== undefined && p.sound === muted) toggleMute();
      setCtl((c) => {
        const n = { ...c, ...p };
        const e = engineRef.current;
        if (e) {
          e.setFill(n.level);
          e.gravityScale = n.gravity;
        }
        if (wmRef.current) wmRef.current.tiltMode = n.tilt;
        return { tilt: n.tilt, level: n.level, gravity: n.gravity };
      });
    },
    [muted, toggleMute],
  );
  const act = useCallback(
    (a: string) => {
      const e = engineRef.current;
      if (!e) return;
      e.audio.unlock();
      if (a === 'wave') e.sendWave(Math.random() < 0.5);
      if (a === 'shake') {
        // a phone shakes itself (and, on iOS, this tap may ask to feel the real thing)
        const m = motionRef.current;
        if (m) {
          void m.request();
          m.shake();
        } else nope();
      }
      if (a === 'toss') e.tossDigit();
      if (a === 'bubbles') e.bubbles();
      // every lone fish swims off and comes back as another species
      if (a === 'newfish') for (const f of e.eco.fish) if (!f.mascot && f.school < 0) f.roam = 0;
      if (a === 'reset') {
        e.reset();
        setCtl({ tilt: false, level: e.fill, gravity: 1 });
        const wm = wmRef.current!;
        wm.tiltMode = false;
        if (wm.state === 'normal') wm.animateTo({ ...wm.defaultRect(), angle: 0, duration: 0.6, ease: 'power3.inOut' });
      }
      const w = winterRef.current;
      // the toggle reads the winter mode itself, not the last render of the panel
      if (a === 'winter' && w) {
        if (w.active && w.phase !== 'thawing') w.thaw();
        else void w.start();
      }
      if (a === 'thaw') w?.thaw();
      if (a === 'fullscreen') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.();
      }
    },
    [nope],
  );
  const changeScene = useCallback((patch: Partial<Scene>) => {
    const changed = setScene(patch);
    setSceneState({ ...scene });
    const e = engineRef.current;
    if (changed.time || changed.season) e?.refreshPage();
    if (changed.season) {
      weatherObj.current?.setSeason(currentSeason());
      const w = winterRef.current;
      const on = !!w && w.active && w.phase !== 'thawing';
      if (currentSeason() === 'winter' && !on) void w?.start();
      if (currentSeason() !== 'winter' && on) w?.thaw();
    }
    if (patch.life !== undefined) e?.spawnLife();
  }, []);
  const setFreeze = useCallback((p: number) => {
    engineRef.current?.audio.unlock();
    winterRef.current?.setFreeze(p);
  }, []);
  const stageInfo = useCallback(() => {
    const wm = wmRef.current;
    return wm ? { w: wm.stageW, h: wm.stageH, scale: wm.stageScale } : { w: stage.w, h: stage.h, scale: stage.scale };
  }, [stage]);

  return (
    <div className={`lv-viewport${PHONE ? ' lv-phone' : ''}${phone && !phone.portrait ? ' lv-land' : ''}`}>
      <div className="lv-stage" ref={stageRef} style={{ width: stage.w, height: stage.h }}>
        {!PHONE && <div className="lv-wall" style={{ backgroundImage: `url(${wallpaperUrl})` }} />}
        <div className="lv-wall lv-wall-winter" ref={winterWallRef} />
        {!PHONE && <canvas className="lv-lake" ref={lakeRef} aria-hidden="true" />}
        {wide && <MacDesktopIcons thumb={wallpaperUrl} />}
        <canvas className="lv-snow lv-snow-back" ref={snowBackRef} aria-hidden="true" />
        <div className="lv-win" ref={winRef}>
          {!PHONE && <SafariToolbar host={location.hostname || 'localhost'} onClose={nope} onMin={nope} onZoom={() => wmRef.current?.toggleMaximize()} />}
          <div className="lv-content" ref={contentRef}>
            <canvas ref={canvasRef} className="lv-gl" />
            <canvas ref={weatherRef} className="lv-gl lv-weather" aria-hidden="true" />
            <div className="lv-overlay">
              {PHONE ? (
                // a phone: no logo or button in the bar, only the menu
                <PhoneMenu
                  apiRef={menuRef}
                  wide={!!phone && !phone.portrait}
                  controls={{ sound: !muted, winter: wst, motion: motionState, act, setSound: (on) => setControls({ sound: on }), setFreeze, scene: sceneState, setScene: changeScene }}
                  onProgress={(p) => {
                    // the front snow falls in front of the page: let it fade while the menu is open
                    const f = snowFrontRef.current;
                    if (f) f.style.opacity = p > 0 ? (1 - p).toFixed(4) : '';
                  }}
                />
              ) : (
                <header className="lv-nav">
                  <a className="lv-logo" href="#" onClick={(e) => e.preventDefault()}>
                    <Logo />
                    TideLab
                  </a>
                  {wide && (
                    <nav className="lv-links">
                      {['Explore', 'Experiments', 'Gallery', 'Docs'].map((l) => (
                        <a key={l} className="lv-link" href="#" onClick={(e) => e.preventDefault()}>
                          {l}
                        </a>
                      ))}
                    </nav>
                  )}
                  <button className="lv-signin">
                    Get Started
                    <Icon d="M5 12h14M13 6l6 6-6 6" />
                  </button>
                </header>
              )}
              <h1 className="sr-only">Lost at Sea</h1>
              <p className="sr-only">Oops, 404. The page drifted away. Give it a shake and bring it back to shore.</p>
              <button
                className="lv-mute"
                onClick={toggleMute}
                aria-pressed={muted}
                aria-label={muted ? 'Turn the water sound on' : 'Turn the water sound off'}
                title={muted ? 'Sound on' : 'Sound off'}
              >
                {muted ? (
                  <Icon d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5" />
                ) : (
                  <Icon d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
                )}
              </button>
              <div className="lv-hint" ref={hintRef} role="status">
                <Glyph name="snow" size={18} />
                {PHONE
                  ? motionState === 'denied' || motionState === 'unavailable'
                    ? 'Frozen solid · tap the ice fast to break it'
                    : 'Frozen solid · tap the ice or shake your phone'
                  : TOUCH
                    ? 'Frozen solid · tap the ice or shake the window'
                    : 'Frozen solid · shake the window to break the ice'}
              </div>
            </div>
          </div>
          <div className="lv-frost-haze" ref={hazeRef} aria-hidden="true" />
          <canvas className="lv-frost" ref={frostRef} aria-hidden="true" />
        </div>
        {!PHONE && <MacMenuBar />}
        {!PHONE && <MacDock size={dockSize} />}
        <canvas className="lv-snow lv-snow-front" ref={snowFrontRef} aria-hidden="true" />
        {/* a phone's controls are in its menu */}
        {!PHONE && (
          <GlassPanel
            c={{ ...ctl, sound: !muted }}
            set={setControls}
            act={act}
            winter={wst}
            setFreeze={setFreeze}
            stage={stageInfo}
            startMin={TOUCH || aspect < 1.25}
            phone={TOUCH ? { top: 34, bottom: DOCK_H + 4 } : null}
            touch={TOUCH}
          />
        )}
      </div>
    </div>
  );
}
