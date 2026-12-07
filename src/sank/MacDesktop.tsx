import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MacFolder, MacIcon, type MacApp } from '../ui/macIcons';

/*
 * The Mac around the page, after macOS 26/27 (Liquid Glass): a see-through
 * menu bar, desktop folders, the glass Dock, and a Safari window toolbar.
 * Glyphs are drawn here in the manner of SF Symbols (round caps, ~1.6 px
 * strokes at 16–18 px).
 */

function Sym({ children, size = 17, w = 1.6, view = 24 }: { children: ReactNode; size?: number; w?: number; view?: number }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${view} ${view}`} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

// ------------------------------------------------------------------ menu bar

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "Fri Dec 4  6:12 AM", as the menu bar writes it */
function menuDate(d: Date) {
  const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
  const mo = d.toLocaleDateString('en-US', { month: 'short' });
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${wd} ${mo} ${d.getDate()} ${t}`;
}

/** "6:12 AM": a phone-sized menu bar keeps only the time */
function menuTime(d: Date) {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function MacMenuBar({
  app = 'Safari',
  menus = ['File', 'Edit', 'View', 'History', 'Bookmarks', 'Window', 'Help'],
  compact = false,
}: {
  app?: string;
  menus?: string[];
  /** a phone-sized screen: the app's name, the status items and the time */
  compact?: boolean;
}) {
  const now = useClock();
  if (compact) menus = [];
  return (
    <div className="mac-menubar mac-font">
      <div className="mac-mb-side">
        <span className="mac-mi mac-apple" aria-label="Apple menu">
          {''}
        </span>
        <span className="mac-mi mac-app">{app}</span>
        {menus.map((m) => (
          <span key={m} className="mac-mi">
            {m}
          </span>
        ))}
      </div>
      <div className="mac-mb-side">
        <span className="mac-mi mac-st" aria-label="Battery">
          <svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true">
            <rect x="0.6" y="0.6" width="23" height="11.8" rx="3.6" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.2" />
            <rect x="2.3" y="2.3" width="16.4" height="8.4" rx="2" fill="currentColor" />
            <path d="M25 4.4v4.2c.9-.3 1.5-1.1 1.5-2.1s-.6-1.8-1.5-2.1z" fill="currentColor" fillOpacity="0.5" />
          </svg>
        </span>
        <span className="mac-mi mac-st" aria-label="Wi-Fi">
          <svg width="17" height="13" viewBox="0 0 17 13" fill="currentColor" aria-hidden="true">
            <path d="M8.5 2.3c2.6 0 5 1 6.8 2.7.2.2.5.2.7 0l.9-.9c.2-.2.2-.5 0-.7C14.7 1.3 11.7 0 8.5 0S2.3 1.3.1 3.4c-.2.2-.2.5 0 .7l.9.9c.2.2.5.2.7 0C3.5 3.3 5.9 2.3 8.5 2.3z" />
            <path d="M8.5 6c1.6 0 3.1.6 4.2 1.6.2.2.5.2.7 0l.9-.9c.2-.2.2-.5 0-.7-1.5-1.4-3.6-2.3-5.8-2.3S4.2 4.6 2.7 6c-.2.2-.2.5 0 .7l.9.9c.2.2.5.2.7 0C5.4 6.6 6.9 6 8.5 6z" />
            <path d="M10.9 9.6c.2-.2.2-.5 0-.7-.7-.6-1.5-.9-2.4-.9s-1.7.3-2.4.9c-.2.2-.2.5 0 .7l2 2c.2.2.6.2.8 0z" />
          </svg>
        </span>
        {!compact && (
        <span className="mac-mi mac-st" aria-label="Spotlight">
          <Sym size={15} w={2}>
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5L21 21" />
          </Sym>
        </span>
        )}
        {!compact && (
        <span className="mac-mi mac-st" aria-label="Control Center">
          <svg width="17" height="15" viewBox="0 0 17 15" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <rect x="0.8" y="0.8" width="15.4" height="5.6" rx="2.8" />
            <circle cx="13.4" cy="3.6" r="1.6" fill="currentColor" stroke="none" />
            <rect x="0.8" y="8.6" width="15.4" height="5.6" rx="2.8" />
            <circle cx="3.6" cy="11.4" r="1.6" fill="currentColor" stroke="none" />
          </svg>
        </span>
        )}
        <span className="mac-mi mac-clock">{compact ? menuTime(now) : menuDate(now)}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ desktop

export function MacDesktopIcons({ thumb }: { thumb?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const items: { name: string; icon: ReactNode }[] = [
    { name: 'Projects', icon: <MacFolder size={68} /> },
    { name: 'Brand Assets', icon: <MacFolder size={68} /> },
    { name: 'Screenshots', icon: <MacFolder size={68} /> },
    { name: 'moodboard.jpg', icon: <div className="mac-thumb">{thumb && <img src={thumb} alt="" />}</div> },
  ];
  return (
    <div className="mac-desk mac-font" onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
      {items.map((it) => (
        <div key={it.name} className={`mac-desk-item${sel === it.name ? ' sel' : ''}`} onPointerDown={() => setSel(it.name)}>
          <div className="ic">{it.icon}</div>
          <span>{it.name}</span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ dock

const DOCK: { app: MacApp; label: string; running?: boolean }[] = [
  { app: 'files', label: 'Files', running: true },
  { app: 'apps', label: 'Apps' },
  { app: 'browser', label: 'Safari', running: true },
  { app: 'messages', label: 'Messages' },
  { app: 'mail', label: 'Mail' },
  { app: 'maps', label: 'Maps' },
  { app: 'photos', label: 'Photos' },
  { app: 'video', label: 'Video' },
  { app: 'calendar', label: 'Calendar' },
  { app: 'notes', label: 'Notes' },
  { app: 'reminders', label: 'Reminders' },
  { app: 'music', label: 'Music' },
  { app: 'studio', label: 'Studio' },
  { app: 'terminal', label: 'Terminal' },
  { app: 'settings', label: 'Settings' },
];

/** a phone-sized Dock: the apps that fit, then the Trash */
const PHONE_DOCK: MacApp[] = ['files', 'browser', 'messages', 'photos', 'music', 'settings'];

export function MacDock({ size = 58, compact = false }: { size?: number; compact?: boolean }) {
  const items = useRef<HTMLDivElement[]>([]);
  const all = compact
    ? [...DOCK.filter((d) => PHONE_DOCK.includes(d.app)), { app: 'trash' as MacApp, label: 'Trash' }]
    : [...DOCK, { app: 'downloads' as MacApp, label: 'Downloads' }, { app: 'trash' as MacApp, label: 'Trash' }];
  // magnification that follows the pointer, as in macOS (a finger does not hover)
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    for (const el of items.current) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2)) / (r.width || size);
      const s = 1 + 0.38 * Math.max(0, 1 - d / 2.8) ** 2;
      el.style.transform = `scale(${s})`;
      el.style.margin = `0 ${(s - 1) * size * 0.42}px`;
    }
  };
  const onLeave = () => {
    for (const el of items.current) {
      if (!el) continue;
      el.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1), margin .28s cubic-bezier(.2,.8,.2,1)';
      el.style.transform = 'scale(1)';
      el.style.margin = '0';
      setTimeout(() => (el.style.transition = ''), 300);
    }
  };
  const bounce = (el: HTMLElement) => {
    el.classList.remove('bounce');
    void el.offsetWidth;
    el.classList.add('bounce');
  };
  return (
    <div className="mac-dock-wrap mac-font">
      <div className="mac-dock" onPointerMove={onMove} onPointerLeave={onLeave}>
        {all.map((d, i) => (
          <div key={d.app} style={{ display: 'contents' }}>
            {(d.app === 'downloads' || (compact && d.app === 'trash')) && <div className="mac-dock-sep" />}
            <div
              className="mac-dock-item"
              style={{ width: size, height: size }}
              ref={(el) => {
                if (el) items.current[i] = el;
              }}
              onClick={(e) => bounce(e.currentTarget)}
            >
              <MacIcon name={d.app} size={size} />
              {'running' in d && d.running && <span className="mac-run" />}
              <span className="mac-tip">{d.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Safari toolbar

export function SafariToolbar({
  host,
  onClose,
  onMin,
  onZoom,
  compact = false,
}: {
  host: string;
  onClose: () => void;
  onMin: () => void;
  onZoom: () => void;
  /** a phone-sized window: the lights and the address, and the whole bar drags */
  compact?: boolean;
}) {
  if (compact)
    return (
      <div className="sf-bar sf-compact lv-drag mac-font">
        <div className="sf-lights" data-nodrag>
          <button className="sf-light r" aria-label="Close" onClick={onClose} />
          <button className="sf-light y" aria-label="Minimize" onClick={onMin} />
          <button className="sf-light g" aria-label="Zoom" onClick={onZoom} />
        </div>
        <div className="sf-addr">
          <span className="sf-host">{host}</span>
          <span className="sf-rl" aria-label="Reload">
            <Sym size={15} w={1.9}>
              <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
              <path d="M18.5 3.5v4h-4" />
            </Sym>
          </span>
        </div>
      </div>
    );
  return (
    <div className="sf-bar lv-drag mac-font">
      <div className="sf-lights" data-nodrag>
        <button className="sf-light r" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 10 10">
            <path d="M3 3l4 4M7 3L3 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
        <button className="sf-light y" aria-label="Minimize" onClick={onMin}>
          <svg viewBox="0 0 10 10">
            <path d="M2.6 5h4.8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
        <button className="sf-light g" aria-label="Zoom" onClick={onZoom}>
          <svg viewBox="0 0 10 10">
            <path d="M3 6.9V3h3.9zM7 3.1V7H3.1z" fill="currentColor" />
          </svg>
        </button>
      </div>
      <div className="sf-pill" data-nodrag>
        <span className="sf-btn" aria-label="Show sidebar">
          <Sym size={18}>
            <rect x="3" y="4.5" width="18" height="15" rx="3.2" />
            <path d="M9.5 4.5v15M5.6 8.2h1.6M5.6 11h1.6" />
          </Sym>
        </span>
        <span className="sf-btn narrow" aria-hidden="true">
          <Sym size={11} w={2.2}>
            <path d="M6 9.5l6 6 6-6" />
          </Sym>
        </span>
      </div>
      <div className="sf-pill" data-nodrag>
        <span className="sf-btn" aria-label="Back">
          <Sym size={17} w={2}>
            <path d="M15 5l-7 7 7 7" />
          </Sym>
        </span>
        <span className="sf-btn dim" aria-label="Forward">
          <Sym size={17} w={2}>
            <path d="M9 5l7 7-7 7" />
          </Sym>
        </span>
      </div>
      <div className="sf-addr" data-nodrag>
        <span className="sf-pg" aria-hidden="true">
          <Sym size={16} w={1.6}>
            <rect x="4.5" y="3.5" width="15" height="17" rx="2.6" />
            <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" />
          </Sym>
        </span>
        <span className="sf-host">{host}</span>
        <span className="sf-rl" aria-label="Reload">
          <Sym size={15} w={1.9}>
            <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
            <path d="M18.5 3.5v4h-4" />
          </Sym>
        </span>
      </div>
      <div className="sf-pill sf-right" data-nodrag>
        <span className="sf-btn" aria-label="Share">
          <Sym size={17} w={1.7}>
            <path d="M12 3.5v11M8.2 7.2L12 3.4l3.8 3.8" />
            <path d="M8 10.5H6.8c-1 0-1.8.8-1.8 1.8v6.4c0 1 .8 1.8 1.8 1.8h10.4c1 0 1.8-.8 1.8-1.8v-6.4c0-1-.8-1.8-1.8-1.8H16" />
          </Sym>
        </span>
        <span className="sf-btn" aria-label="New tab">
          <Sym size={17} w={1.8}>
            <path d="M12 5v14M5 12h14" />
          </Sym>
        </span>
        <span className="sf-btn" aria-label="Show tab overview">
          <Sym size={17} w={1.6}>
            <rect x="3.5" y="7.5" width="13" height="13" rx="2.6" />
            <path d="M8 4.5h9.2c1.5 0 2.8 1.3 2.8 2.8V16" />
          </Sym>
        </span>
      </div>
    </div>
  );
}
