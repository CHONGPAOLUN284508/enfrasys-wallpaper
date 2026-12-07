import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppIcon, Glyph, TrashIcon, type AppName } from './icons';

// ------------------------------------------------------------------ menu bar

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function MenuBar() {
  const now = useClock();
  const day = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return (
    <div className="menubar">
      <div className="mb-left">
        <div className="mb-item logo" aria-label="Aqua OS">
          <svg width="15" height="17" viewBox="0 0 24 27" fill="#fff">
            <path d="M12 1s9 9.6 9 15.6A9 9 0 0 1 3 16.6C3 10.6 12 1 12 1z" />
          </svg>
        </div>
        <div className="mb-item app">Wave</div>
        {['File', 'Edit', 'View', 'History', 'Bookmarks', 'Profiles', 'Tab', 'Window', 'Help'].map((m) => (
          <div key={m} className="mb-item">
            {m}
          </div>
        ))}
      </div>
      <div className="mb-right">
        <div className="mb-item battery" aria-label="Battery 82%">
          <i>
            <b />
          </i>
          <s />
        </div>
        <div className="mb-item">
          <Glyph name="wifi" size={16} />
        </div>
        <div className="mb-item">
          <Glyph name="search" size={15} />
        </div>
        <div className="mb-item">
          <Glyph name="cc" size={16} />
        </div>
        <div className="mb-item mb-clock">
          {day}&nbsp;&nbsp;{time}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ desktop icons

function Folder({ tint = '#5fb0f4' }: { tint?: string }) {
  return (
    <svg width="64" height="54" viewBox="0 0 64 54">
      <defs>
        <linearGradient id={`fb-${tint}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9dcff" />
          <stop offset="1" stopColor={tint} />
        </linearGradient>
      </defs>
      <path d="M3 8c0-2.8 2.2-5 5-5h15l5 5h28c2.8 0 5 2.2 5 5v3H3z" fill="#6cb8f2" />
      <path d="M3 13c0-2.8 2.2-5 5-5h48c2.8 0 5 2.2 5 5v33c0 2.8-2.2 5-5 5H8c-2.8 0-5-2.2-5-5z" fill={`url(#fb-${tint})`} />
      <path d="M3 14h58" stroke="rgba(255,255,255,.55)" strokeWidth="1" />
    </svg>
  );
}

export function DesktopIcons({ thumb }: { thumb?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const items: { name: string; icon: ReactNode }[] = [
    { name: 'Projects', icon: <Folder /> },
    { name: 'Brand Assets', icon: <Folder /> },
    { name: 'Screenshots', icon: <Folder /> },
    {
      name: 'moodboard.jpg',
      icon: <div className="thumb">{thumb && <img src={thumb} alt="" />}</div>,
    },
  ];
  return (
    <div className="desk-icons">
      {items.map((it) => (
        <div key={it.name} className={`desk-icon${sel === it.name ? ' sel' : ''}`} onPointerDown={() => setSel(it.name)}>
          <div className="ic">{it.icon}</div>
          <span>{it.name}</span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ dock

const DOCK: { name: AppName; label: string; running?: boolean }[] = [
  { name: 'files', label: 'Files', running: true },
  { name: 'wave', label: 'Wave', running: true },
  { name: 'mail', label: 'Mail' },
  { name: 'messages', label: 'Messages' },
  { name: 'music', label: 'Music' },
  { name: 'photos', label: 'Photos' },
  { name: 'calendar', label: 'Calendar' },
  { name: 'notes', label: 'Notes' },
  { name: 'maps', label: 'Maps' },
  { name: 'studio', label: 'Studio' },
  { name: 'terminal', label: 'Terminal' },
  { name: 'settings', label: 'Settings' },
];

export function Dock({
  onApp,
  trashFill,
  trashHot,
  bubbleKey,
  dockRef,
}: {
  onApp: (name: AppName, el: HTMLElement) => void;
  trashFill: number;
  trashHot: boolean;
  bubbleKey: number;
  dockRef: React.RefObject<HTMLDivElement | null>;
}) {
  const items = useRef<HTMLDivElement[]>([]);
  // macOS-style magnification that follows the pointer
  const onMove = (e: React.PointerEvent) => {
    for (const el of items.current) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const d = Math.abs(e.clientX - cx) / (r.width || 54);
      const s = 1 + 0.42 * Math.max(0, 1 - d / 2.6) ** 2;
      el.style.transform = `scale(${s})`;
      el.style.margin = `0 ${(s - 1) * 22}px`;
    }
  };
  const onLeave = () => {
    for (const el of items.current) {
      if (!el) continue;
      el.style.transition = 'transform .25s, margin .25s';
      el.style.transform = 'scale(1)';
      el.style.margin = '0';
      setTimeout(() => (el.style.transition = ''), 260);
    }
  };
  const bubbles = Array.from({ length: 9 }, (_, i) => i);
  return (
    <div className="dock-wrap">
      <div className="dock" ref={dockRef} onPointerMove={onMove} onPointerLeave={onLeave}>
        {DOCK.map((d, i) => (
          <div
            key={d.name}
            className="dock-item"
            data-app={d.name}
            ref={(el) => {
              if (el) items.current[i] = el;
            }}
            onClick={(e) => onApp(d.name, e.currentTarget)}
          >
            <AppIcon name={d.name} size={54} uid="-dock" />
            {d.running && <span className="run" />}
            <span className="dock-tip">{d.label}</span>
          </div>
        ))}
        <div className="dock-sep" />
        <div
          className="dock-item"
          data-app="downloads"
          ref={(el) => {
            if (el) items.current[DOCK.length] = el;
          }}
        >
          <AppIcon name="downloads" size={54} uid="-dock" />
          <span className="dock-tip">Downloads</span>
        </div>
        <div
          className={`dock-item trash-slot${trashHot ? ' hot' : ''}`}
          data-app="trash"
          ref={(el) => {
            if (el) items.current[DOCK.length + 1] = el;
          }}
        >
          <TrashIcon size={54} uid="-dock" fill={trashFill} />
          {bubbleKey > 0 && (
            <div className="trash-bubbles" key={bubbleKey}>
              {bubbles.map((b) => (
                <i
                  key={b}
                  style={{
                    left: `${8 + Math.random() * 24}px`,
                    width: `${3 + Math.random() * 6}px`,
                    height: `${3 + Math.random() * 6}px`,
                    animationDelay: `${b * 0.12}s`,
                    ['--dx' as string]: `${(Math.random() - 0.5) * 20}px`,
                  }}
                />
              ))}
            </div>
          )}
          <span className="dock-tip">Trash</span>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ window chrome

export function WindowChrome({ onClose, onMin, onMax }: { onClose: () => void; onMin: () => void; onMax: () => void }) {
  return (
    <>
      <div className="win-tabs win-drag">
        <div className="lights" data-nodrag>
          <button className="light r" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 10 10">
              <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
          <button className="light y" aria-label="Minimize" onClick={onMin}>
            <svg viewBox="0 0 10 10">
              <path d="M2 5h6" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
          <button className="light g" aria-label="Zoom" onClick={onMax}>
            <svg viewBox="0 0 10 10">
              <path d="M2.6 6.8V2.6h4.2zM7.4 3.2v4.2H3.2z" fill="currentColor" />
            </svg>
          </button>
        </div>
        <div className="tab active">
          <span className="fav">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M12 2.2s7.2 7.8 7.2 12.8a7.2 7.2 0 0 1-14.4 0C4.8 10 12 2.2 12 2.2z" fill="#7fd0c7" />
            </svg>
          </span>
          <span className="t">AQUA — Design in Motion</span>
          <span className="x">
            <Glyph name="x" />
          </span>
        </div>
        <div className="tab">
          <span className="fav">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <rect x="3" y="3" width="18" height="18" rx="5" fill="#c9a26b" />
              <path d="M7 15l3-4 3 3 2-2 3 3" stroke="#fff" strokeWidth="1.6" fill="none" />
            </svg>
          </span>
          <span className="t">Field notes — Moodboard</span>
        </div>
        <div className="tab-new">
          <Glyph name="plus" />
        </div>
      </div>
      <div className="win-bar win-drag">
        <div className="nav-b">
          <Glyph name="back" />
        </div>
        <div className="nav-b dim">
          <Glyph name="fwd" />
        </div>
        <div className="nav-b">
          <Glyph name="reload" />
        </div>
        <div className="omni" data-nodrag>
          <span className="lk">
            <Glyph name="lock" />
          </span>
          <span className="url">
            aqua.studio<em>/</em>
          </span>
          <span className="st">
            <Glyph name="star" />
          </span>
        </div>
        <div className="nav-b">
          <Glyph name="puzzle" />
        </div>
        <div className="avatar" />
        <div className="nav-b">
          <Glyph name="dots" />
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ control panel

export interface Controls {
  sound: boolean;
  tilt: boolean;
  level: number;
  gravity: number;
}

export function ControlPanel({
  hidden,
  c,
  set,
  act,
  phase,
  startMin = false,
}: {
  startMin?: boolean;
  hidden: boolean;
  c: Controls;
  set: (p: Partial<Controls>) => void;
  act: (a: string) => void;
  phase: string;
}) {
  const [min, setMin] = useState(startMin);
  const flooded = phase === 'aquarium' || phase === 'flood';
  return (
    <div className={`ctl${hidden ? ' hidden' : ''}${min ? ' min' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <h4>
        <span>Aqua controls</span>
        <button aria-label={min ? 'Expand' : 'Collapse'} onClick={() => setMin(!min)} style={{ transform: min ? 'rotate(-90deg)' : 'none' }}>
          <Glyph name="chevron" size={14} />
        </button>
      </h4>
      <div className="ctl-grid">
        <button className="ctl-b" onClick={() => act('tsunami')}>
          <Glyph name="waves" />
          {flooded ? 'Send a wave' : 'Tsunami'}
        </button>
        <button className="ctl-b" onClick={() => act('shake')}>
          <Glyph name="shake" />
          Shake window
        </button>
        <button className={`ctl-b${c.tilt ? ' on' : ''}`} onClick={() => set({ tilt: !c.tilt })}>
          <Glyph name="tilt" />
          Tilt mode
        </button>
        <button className="ctl-b" onClick={() => act('drain')}>
          <Glyph name="drain" />
          Drain
        </button>
        <button className="ctl-b" onClick={() => act('add')}>
          <Glyph name="cube" />
          Add object
        </button>
        <button className={`ctl-b${c.sound ? ' on' : ''}`} onClick={() => set({ sound: !c.sound })}>
          <Glyph name={c.sound ? 'volume' : 'mute'} />
          Sound {c.sound ? 'on' : 'off'}
        </button>
        <div className="ctl-s">
          <label>
            <span>Water level</span>
            <span>{Math.round(c.level * 100)}%</span>
          </label>
          <input type="range" min={25} max={80} value={Math.round(c.level * 100)} onChange={(e) => set({ level: +e.target.value / 100 })} />
        </div>
        <div className="ctl-s">
          <label>
            <span>Gravity</span>
            <span>{c.gravity.toFixed(1)}×</span>
          </label>
          <input type="range" min={30} max={200} value={Math.round(c.gravity * 100)} onChange={(e) => set({ gravity: +e.target.value / 100 })} />
        </div>
        <button className="ctl-b" onClick={() => act('reset')}>
          <Glyph name="reset" />
          Reset
        </button>
        <button className="ctl-b" onClick={() => act('demo')}>
          <Glyph name="film" />
          Replay demo
        </button>
        <button className="ctl-b wide" onClick={() => act('fullscreen')}>
          <Glyph name="expand" />
          &nbsp;Fullscreen
        </button>
      </div>
      <div className="ctl-keys">⌥ drag the title bar to tilt · drag pieces to throw them · click the drain grate</div>
    </div>
  );
}

export function VCursor({ cref }: { cref: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div className="vcursor" ref={cref}>
      <svg width="26" height="26" viewBox="0 0 26 26">
        <path d="M5 3l14.5 10.4-6.4 1 3.6 7.4-3 1.4-3.6-7.5L5 20.5z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <span className="press" />
    </div>
  );
}
