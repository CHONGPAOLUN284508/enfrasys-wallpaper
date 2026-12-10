import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import gsap from 'gsap';
import { Glyph } from '../ui/icons';
import type { WinterControls } from './GlassPanel';
import type { MotionState } from './PhoneMotion';
import { SEASONS, TIMES, type Scene } from './ambience';

/** what window.sank.menu drives (and the tests read) */
export interface PhoneMenuApi {
  open(): void;
  close(): void;
  toggle(): void;
  /** where it is heading: true from the moment it starts to open */
  readonly isOpen: boolean;
  /** how far open it is drawn, 0..1 */
  readonly progress: number;
}

/** a phone's controls (the desktop's panel), in the menu under the links */
export interface PhoneControls {
  sound: boolean;
  winter: WinterControls;
  motion: MotionState;
  /** the panel's actions: wave, bubbles, toss, shake, reset, winter, thaw */
  act: (a: string) => void;
  setSound: (on: boolean) => void;
  setFreeze: (p: number) => void;
  /** the light, the weather and the life in the tank */
  scene: Scene;
  setScene: (patch: Partial<Scene>) => void;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const LINKS = ['Explore', 'Experiments', 'Gallery', 'Docs'];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * A phone's top bar (the page's header): only a menu button, in the top
 * right corner of the page.
 * It opens a menu over the page with its links and Get Started, then the
 * controls (the desktop's panel: Play, and the Winter Edition);
 * the button turns into an X, and the X, a tap anywhere outside the menu, or
 * Escape closes it. The motion is a gsap tween, so a film captured on the
 * engine's manual clock steps it frame by frame like everything else (no CSS
 * transitions, timers or frames of its own).
 */
export function PhoneMenu({
  apiRef,
  wide,
  controls: c,
  onProgress,
}: {
  apiRef: MutableRefObject<PhoneMenuApi | null>;
  wide: boolean;
  controls: PhoneControls;
  /** how far open the menu is drawn, each frame of its motion (the page fades its front snow by it) */
  onProgress?: (p: number) => void;
}) {
  const burgerRef = useRef<HTMLButtonElement>(null);
  const progressRef = useRef(onProgress);
  useEffect(() => {
    progressRef.current = onProgress;
  });
  const menuRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const burger = burgerRef.current!;
    const menu = menuRef.current!;
    const scrim = scrimRef.current!;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('.lv-menu-item, .lv-menu-sec, .lv-menu-grid, .lv-menu-row, .lv-menu-slider'));
    const s = { p: 0, open: false };
    let tween: gsap.core.Tween | null = null;
    const draw = () => {
      const p = s.p;
      const shown = p > 0.001 ? 'visible' : 'hidden';
      burger.style.setProperty('--m', p.toFixed(4));
      scrim.style.visibility = shown;
      scrim.style.opacity = p.toFixed(4);
      menu.style.visibility = shown;
      menu.style.opacity = clamp01(p * 1.5).toFixed(4);
      menu.style.transform = `translateY(${((1 - p) * -12).toFixed(2)}px) scale(${(0.965 + 0.035 * p).toFixed(4)})`;
      // the rows follow the card down, one after another
      items.forEach((el, i) => {
        const q = clamp01(p * 1.35 - i * 0.045);
        el.style.opacity = q.toFixed(4);
        el.style.transform = `translateY(${((1 - q) * -8).toFixed(2)}px)`;
      });
      progressRef.current?.(p);
    };
    const go = (to: boolean) => {
      if (s.open === to) return;
      s.open = to;
      setOpen(to);
      tween?.kill();
      tween = gsap.to(s, { p: to ? 1 : 0, duration: to ? 0.34 : 0.24, ease: to ? 'power3.out' : 'power2.in', onUpdate: draw, onComplete: draw });
    };
    apiRef.current = {
      open: () => go(true),
      close: () => go(false),
      toggle: () => go(!s.open),
      get isOpen() {
        return s.open;
      },
      get progress() {
        return s.p;
      },
    };
    draw();
    // a tap anywhere but the menu and its button closes it (the dimmed page
    // under it only closes it: the water does not take that tap)
    const outside = (e: PointerEvent) => {
      if (!s.open) return;
      const t = e.target as Element | null;
      if (t?.closest?.('.lv-menu, .lv-burger')) return;
      go(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && s.open) go(false);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key);
      tween?.kill();
      apiRef.current = null;
    };
  }, [apiRef]);

  const pick = (e: { preventDefault(): void }) => {
    e.preventDefault();
    apiRef.current?.close();
  };
  // a control that makes something happen in the tank closes the menu, so it can be seen
  const run = (a: string) => () => {
    c.act(a);
    apiRef.current?.close();
  };
  const w = c.winter;
  const freezeLabel = w.phase === 'thawing' ? 'thawing' : w.phase === 'breaking' ? 'breaking' : `${Math.round(w.freeze * 100)}%`;
  return (
    <>
      <div className="lv-scrim" ref={scrimRef} aria-hidden="true" />
      <header className="lv-nav">
        <button
          className="lv-burger"
          ref={burgerRef}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="lv-menu"
          onClick={() => apiRef.current?.toggle()}
        >
          <i />
          <i />
          <i />
        </button>
      </header>
      <nav id="lv-menu" className={`lv-menu${wide ? ' wide' : ''}`} ref={menuRef} aria-label="Menu">
        {LINKS.map((l) => (
          <a key={l} className="lv-menu-item" href="#" onClick={pick}>
            {l}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </a>
        ))}
        <button className="lv-menu-item lv-menu-cta" onClick={pick}>
          Get Started
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
        <div className="lv-menu-ctl" role="group" aria-label="Aqua controls">
          <div className="lv-menu-sec">Light</div>
          <div className="lv-menu-grid">
            {(['auto', ...TIMES] as const).map((t) => (
              <button key={t} className={`lv-menu-b${c.scene.time === t ? ' on' : ''}`} data-ctl={`time-${t}`} aria-pressed={c.scene.time === t} onClick={() => c.setScene({ time: t })}>
                {t === 'auto' ? 'Clock' : cap(t)}
              </button>
            ))}
          </div>
          <div className="lv-menu-sec">Weather</div>
          <div className="lv-menu-grid">
            {(['random', ...SEASONS] as const).map((t) => (
              <button key={t} className={`lv-menu-b${c.scene.season === t ? ' on' : ''}`} data-ctl={`season-${t}`} aria-pressed={c.scene.season === t} onClick={() => c.setScene({ season: t })}>
                {cap(t)}
              </button>
            ))}
          </div>
          <div className="lv-menu-sec">Sea life</div>
          <div className="lv-menu-grid">
            {(['Few', 'Normal', 'Lots'] as const).map((l, i) => (
              <button key={l} className={`lv-menu-b${c.scene.life === i ? ' on' : ''}`} data-ctl={`life-${i}`} aria-pressed={c.scene.life === i} onClick={() => c.setScene({ life: i as Scene['life'] })}>
                {l}
              </button>
            ))}
          </div>
          <div className="lv-menu-row">
            <button className={`lv-menu-b${c.scene.birds ? ' on' : ''}`} data-ctl="birds" aria-pressed={c.scene.birds} onClick={() => c.setScene({ birds: !c.scene.birds })}>
              Birds {c.scene.birds ? 'on' : 'off'}
            </button>
            <button className="lv-menu-b" data-ctl="newfish" onClick={run('newfish')}>
              New fish
            </button>
          </div>
          <div className="lv-menu-sec">Play</div>
          <div className="lv-menu-grid">
            <button className="lv-menu-b" data-ctl="wave" onClick={run('wave')}>
              <Glyph name="waves" />
              Waves
            </button>
            <button className="lv-menu-b" data-ctl="bubbles" onClick={run('bubbles')}>
              <Glyph name="drop" />
              Bubbles
            </button>
            <button className="lv-menu-b" data-ctl="toss" onClick={run('toss')}>
              <Glyph name="cube" />
              Toss
            </button>
            <button className="lv-menu-b" data-ctl="shake" onClick={run('shake')}>
              <Glyph name="shake" />
              Shake
            </button>
            <button className={`lv-menu-b${c.sound ? ' on' : ''}`} data-ctl="sound" aria-pressed={c.sound} onClick={() => c.setSound(!c.sound)}>
              <Glyph name={c.sound ? 'volume' : 'mute'} />
              Sound
            </button>
            <button className="lv-menu-b" data-ctl="reset" onClick={run('reset')}>
              <Glyph name="reset" />
              Reset
            </button>
          </div>
          <div className="lv-menu-sec">Winter Edition</div>
          <div className="lv-menu-row">
            <button className={`lv-menu-b${w.on ? ' on' : ''}`} data-ctl="winter" aria-pressed={w.on} onClick={run('winter')}>
              <Glyph name="snow" />
              Winter {w.on ? 'on' : 'off'}
            </button>
            <button className="lv-menu-b" data-ctl="thaw" disabled={!w.on || w.phase === 'thawing'} onClick={run('thaw')}>
              <Glyph name="thaw" />
              Thaw
            </button>
          </div>
          <label className="lv-menu-slider">
            <span>Freeze</span>
            <span>{freezeLabel}</span>
            <input
              type="range"
              data-ctl="freeze"
              min={0}
              max={100}
              value={Math.round(w.target * 100)}
              style={{ ['--v' as string]: `${w.target * 100}%` }}
              onChange={(e) => c.setFreeze(+e.target.value / 100)}
              aria-label="How far the water is frozen"
            />
          </label>
        </div>
      </nav>
    </>
  );
}
