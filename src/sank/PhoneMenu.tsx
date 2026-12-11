import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import gsap from 'gsap';
import { Glyph } from '../ui/icons';
import type { WinterControls } from './GlassPanel';
import type { MotionState } from './PhoneMotion';
import { FONTS, SEASONS, TIMES, type Scene, type TitleFont } from './ambience';
import { pageWords } from './page';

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

const FONT_LOOK: Record<TitleFont, [string, string]> = {
  '3d': ['3D', "800 14px Montserrat, Inter, sans-serif"],
  bold: ['Bold', "800 14px Montserrat, Inter, sans-serif"],
  script: ['Script', "400 19px 'Great Vibes', serif"],
  serif: ['Serif', "italic 400 17px 'Instrument Serif', serif"],
  clean: ['Clean', '700 14px Inter, sans-serif'],
};
/** the words' colours on offer, besides the sky's own */
const SWATCHES = ['#ffffff', '#d8f6ff', '#7af2df', '#12b5a5', '#1f6fd1', '#1b2a6b', '#8e5cf7', '#ff7eb6', '#ff6f61', '#ff9a3d', '#ffd54a', '#111418'];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * A phone's top bar (the page's header): only a menu button, in the top
 * right corner of the page.
 * It opens a menu over the page with the wallpaper's words (typed, with a
 * font and a colour), then the controls (the scene, Play, and the Winter Edition);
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
    const items = Array.from(menu.querySelectorAll<HTMLElement>('.lv-menu-sec, .lv-menu-grid, .lv-menu-row, .lv-menu-slider, .lv-menu-field, .lv-menu-swatches, .lv-menu-note'));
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

  // the words as typed, kept apart till Apply; filled with what the page shows each time the menu opens
  const [draft, setDraft] = useState({ eye: '', h1: '', sub: '', word: '' });
  useEffect(() => {
    if (!open) return;
    const w = pageWords();
    setDraft({ eye: w.eye, h1: w.h1, sub: `${w.sub1} ${w.sub2}`.trim(), word: c.scene.word ?? 'ENFRASYS' });
  }, [open, c.scene.word]);
  const field = (k: keyof typeof draft, label: string, max: number) => (
    <label className="lv-menu-field">
      <span>{label}</span>
      <input
        type="text"
        value={draft[k]}
        maxLength={max}
        spellCheck={false}
        data-ctl={`words-${k}`}
        onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && c.setScene({ ...draft })}
      />
    </label>
  );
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
        <div className="lv-menu-words" role="group" aria-label="Wallpaper words">
          <div className="lv-menu-sec">Words</div>
          {field('eye', 'Small line', 60)}
          {field('h1', 'Title', 60)}
          {field('sub', 'Subtitle', 80)}
          {field('word', 'Floating word', 12)}
          <div className="lv-menu-row">
            <button className="lv-menu-b on" data-ctl="words-apply" onClick={() => c.setScene({ ...draft })}>
              Apply
            </button>
            <button
              className="lv-menu-b"
              data-ctl="words-reset"
              onClick={() => c.setScene({ eye: undefined, h1: undefined, sub: undefined, word: undefined, font: '3d', color: 'auto' })}
            >
              Reset
            </button>
          </div>
          <div className="lv-menu-note">On a Lively wallpaper, typing needs Wallpaper input set to Mouse &amp; Keyboard.</div>
          <div className="lv-menu-sec">Title font</div>
          <div className="lv-menu-grid">
            {FONTS.map((f) => (
              <button key={f} className={`lv-menu-b${c.scene.font === f ? ' on' : ''}`} data-ctl={`font-${f}`} aria-pressed={c.scene.font === f} style={{ font: FONT_LOOK[f][1] }} onClick={() => c.setScene({ font: f })}>
                {FONT_LOOK[f][0]}
              </button>
            ))}
          </div>
          <div className="lv-menu-sec">Colour</div>
          <div className="lv-menu-swatches">
            <button className={`lv-menu-sw auto${c.scene.color === 'auto' ? ' on' : ''}`} data-ctl="color-auto" aria-pressed={c.scene.color === 'auto'} aria-label="Follows the sky" onClick={() => c.setScene({ color: 'auto' })}>
              Sky
            </button>
            {SWATCHES.map((h) => (
              <button key={h} className={`lv-menu-sw${c.scene.color === h ? ' on' : ''}`} data-ctl={`color-${h.slice(1)}`} aria-pressed={c.scene.color === h} aria-label={h} style={{ background: h }} onClick={() => c.setScene({ color: h })} />
            ))}
          </div>
        </div>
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
