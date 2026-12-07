import type { JSX, ReactNode } from 'react';

/**
 * Original app icons for the dock, desktop and site, drawn as SVG so they
 * stay sharp at any size and rasterize cleanly into textures.
 */

export type AppName =
  | 'files'
  | 'wave'
  | 'mail'
  | 'messages'
  | 'music'
  | 'photos'
  | 'calendar'
  | 'notes'
  | 'maps'
  | 'studio'
  | 'terminal'
  | 'settings'
  | 'downloads'
  | 'trash';

const SQ = 'M50 0h28c14 0 22 8 22 22v56c0 14-8 22-22 22H22C8 100 0 92 0 78V22C0 8 8 0 22 0z';

function Squircle({ id, stops, children }: { id: string; stops: [string, string]; children?: ReactNode }) {
  return (
    <>
      <defs>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={stops[0]} />
          <stop offset="1" stopColor={stops[1]} />
        </linearGradient>
        <linearGradient id={`hl-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={SQ} fill={`url(#g-${id})`} />
      {children}
      <path d={SQ} fill={`url(#hl-${id})`} />
      <path d={SQ} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
    </>
  );
}

export function AppIcon({ name, size = 52, uid = '' }: { name: AppName; size?: number; uid?: string }) {
  const id = `${name}${uid}`;
  let body: JSX.Element;
  switch (name) {
    case 'files':
      body = (
        <Squircle id={id} stops={['#7cc7ff', '#1a7ff0']}>
          <path d="M22 34c0-3 2-5 5-5h14l5 5h27c3 0 5 2 5 5v29c0 3-2 5-5 5H27c-3 0-5-2-5-5z" fill="#d9eeff" />
          <path d="M22 42c0-3 2-5 5-5h46c3 0 5 2 5 5v26c0 3-2 5-5 5H27c-3 0-5-2-5-5z" fill="#fff" />
          <path d="M22 42c0-3 2-5 5-5h46c3 0 5 2 5 5v4H22z" fill="#eaf5ff" />
        </Squircle>
      );
      break;
    case 'wave':
      body = (
        <Squircle id={id} stops={['#2bd0c4', '#0b4f8f']}>
          <circle cx="50" cy="50" r="30" fill="none" stroke="#fff" strokeWidth="5" opacity="0.95" />
          <path d="M24 55c7-8 13-8 19 0s13 8 19 0 11-8 16-2" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
          <path d="M30 41c5-5 9-5 13 0s9 5 13 0 8-5 12-1" fill="none" stroke="#bff6ef" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
        </Squircle>
      );
      break;
    case 'mail':
      body = (
        <Squircle id={id} stops={['#5ec6ff', '#1563e0']}>
          <rect x="20" y="30" width="60" height="42" rx="6" fill="#fff" />
          <path d="M21 33l29 22 29-22" fill="none" stroke="#9cc8f5" strokeWidth="4" strokeLinejoin="round" />
        </Squircle>
      );
      break;
    case 'messages':
      body = (
        <Squircle id={id} stops={['#6df08a', '#16b33f']}>
          <path d="M50 24c17 0 30 11 30 24S67 72 50 72c-4 0-8-.6-11-1.7L26 76l4-10c-4-4.5-6-11-6-18 0-13 9-24 26-24z" fill="#fff" />
        </Squircle>
      );
      break;
    case 'music':
      body = (
        <Squircle id={id} stops={['#ff7a8a', '#f2264b']}>
          <path d="M42 30l30-7v36" fill="none" stroke="#fff" strokeWidth="6" strokeLinejoin="round" />
          <path d="M42 30v36" stroke="#fff" strokeWidth="6" />
          <ellipse cx="35" cy="67" rx="9" ry="7" fill="#fff" />
          <ellipse cx="65" cy="60" rx="9" ry="7" fill="#fff" />
        </Squircle>
      );
      break;
    case 'photos':
      body = (
        <Squircle id={id} stops={['#ffd27a', '#ff7b54']}>
          <circle cx="62" cy="40" r="10" fill="#fff6d8" />
          <path d="M0 70l26-22 18 14 16-10 40 26v10c0 8-6 12-14 12H14C6 100 0 96 0 88z" fill="#3b2a6b" opacity="0.9" />
          <path d="M0 80l30-16 20 10 18-6 32 14v6c0 8-6 12-14 12H14C6 100 0 96 0 88z" fill="#24184a" />
        </Squircle>
      );
      break;
    case 'calendar':
      body = (
        <Squircle id={id} stops={['#ffffff', '#ececec']}>
          <text x="50" y="30" textAnchor="middle" fontFamily="Inter" fontWeight="700" fontSize="15" fill="#f0393a" letterSpacing="1">
            DEC
          </text>
          <text x="50" y="76" textAnchor="middle" fontFamily="Inter" fontWeight="300" fontSize="46" fill="#1d1d1f">
            3
          </text>
        </Squircle>
      );
      break;
    case 'notes':
      body = (
        <Squircle id={id} stops={['#fffdf4', '#f3eed8']}>
          <path d="M0 22C0 8 8 0 22 0h56c14 0 22 8 22 22v8H0z" fill="#ffd23f" />
          {[44, 56, 68, 80].map((y) => (
            <path key={y} d={`M14 ${y}h72`} stroke="#d8d2bd" strokeWidth="2" />
          ))}
        </Squircle>
      );
      break;
    case 'maps':
      body = (
        <Squircle id={id} stops={['#d8f0c8', '#a9dc8f']}>
          <path d="M0 62c20-6 34 6 52-2s32-14 48-8v26c0 14-8 22-22 22H22C8 100 0 92 0 78z" fill="#7cc6f2" />
          <path d="M8 0l18 100M60 0L44 100" stroke="#fff" strokeWidth="5" opacity="0.9" />
          <path d="M62 22c-8 0-13 6-13 12 0 9 13 21 13 21s13-12 13-21c0-6-5-12-13-12z" fill="#ff3b30" />
          <circle cx="62" cy="34" r="4.5" fill="#fff" />
        </Squircle>
      );
      break;
    case 'studio':
      body = (
        <Squircle id={id} stops={['#9b7bff', '#4b2fd6']}>
          <path d="M50 20l20 34-20 26-20-26z" fill="#fff" />
          <path d="M50 20v38" stroke="#4b2fd6" strokeWidth="3" />
          <circle cx="50" cy="58" r="5" fill="#4b2fd6" />
        </Squircle>
      );
      break;
    case 'terminal':
      body = (
        <Squircle id={id} stops={['#3b3d42', '#141518']}>
          <path d="M26 38l14 12-14 12" fill="none" stroke="#e8e8e8" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M46 64h26" stroke="#e8e8e8" strokeWidth="6" strokeLinecap="round" />
        </Squircle>
      );
      break;
    case 'settings':
      body = (
        <Squircle id={id} stops={['#c9ccd3', '#7c8089']}>
          <g transform="translate(50 50)">
            {Array.from({ length: 12 }, (_, i) => (
              <rect key={i} x="-4" y="-33" width="8" height="12" rx="2" fill="#3c3f46" transform={`rotate(${i * 30})`} />
            ))}
            <circle r="24" fill="#3c3f46" />
            <circle r="15" fill="#c2c5cc" />
            <circle r="7" fill="#3c3f46" />
          </g>
        </Squircle>
      );
      break;
    case 'downloads':
      body = (
        <Squircle id={id} stops={['#7cc7ff', '#2a84f0']}>
          <circle cx="50" cy="50" r="28" fill="#fff" opacity="0.95" />
          <path d="M50 34v28M38 51l12 12 12-12" fill="none" stroke="#2a84f0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </Squircle>
      );
      break;
    case 'trash':
      return <TrashIcon size={size} uid={uid} fill={0} />;
  }
  return (
    <svg width={size} height={size} viewBox="-2 -2 104 104" className="app-icon" aria-hidden="true">
      {body}
    </svg>
  );
}

/** a mesh trash can; `fill` (0..1) shows water inside it */
export function TrashIcon({ size = 52, uid = '', fill = 0 }: { size?: number; uid?: string; fill?: number }) {
  const id = `trash${uid}`;
  const top = 30;
  const bottom = 92;
  const wy = bottom - (bottom - top - 4) * fill;
  return (
    <svg width={size} height={size} viewBox="-2 -2 104 104" className="app-icon trash-icon" aria-hidden="true">
      <defs>
        <linearGradient id={`tb-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d6dbe2" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.8" />
          <stop offset="1" stopColor="#c5cbd3" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id={`tw-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fe3e0" stopOpacity="0.95" />
          <stop offset="1" stopColor="#1b6e8f" stopOpacity="0.95" />
        </linearGradient>
        <clipPath id={`tc-${id}`}>
          <path d="M22 26h56l-5 64c-.4 4-3 6-7 6H34c-4 0-6.6-2-7-6z" />
        </clipPath>
        <pattern id={`tm-${id}`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 0h6M0 0v6" stroke="rgba(60,70,85,0.45)" strokeWidth="1" />
        </pattern>
      </defs>
      <path d="M22 26h56l-5 64c-.4 4-3 6-7 6H34c-4 0-6.6-2-7-6z" fill={`url(#tb-${id})`} />
      <g clipPath={`url(#tc-${id})`}>
        {fill > 0 && <rect className="trash-water" x="0" y={wy} width="100" height="100" fill={`url(#tw-${id})`} />}
        <rect x="0" y="0" width="100" height="100" fill={`url(#tm-${id})`} />
      </g>
      <path d="M22 26h56l-5 64c-.4 4-3 6-7 6H34c-4 0-6.6-2-7-6z" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="1.5" />
      <rect x="18" y="18" width="64" height="9" rx="4.5" fill="#eef1f5" stroke="rgba(120,130,145,0.6)" strokeWidth="1" />
    </svg>
  );
}

/** small line icons used in chrome and menus */
export function Glyph({ name, size = 16 }: { name: string; size?: number }) {
  const s = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'back':
      return <svg {...s}><path d="M15 5l-7 7 7 7" /></svg>;
    case 'fwd':
      return <svg {...s}><path d="M9 5l7 7-7 7" /></svg>;
    case 'reload':
      return <svg {...s}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>;
    case 'lock':
      return <svg {...s}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
    case 'star':
      return <svg {...s}><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" /></svg>;
    case 'puzzle':
      return <svg {...s}><path d="M9 4h4v2.5a1.5 1.5 0 0 0 3 0V4h4v5h-2.5a1.5 1.5 0 0 0 0 3H20v8h-5v-2.5a1.5 1.5 0 0 0-3 0V20H4v-6h2.5a1.5 1.5 0 0 0 0-3H4V4h5" /></svg>;
    case 'dots':
      return <svg {...s}><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
    case 'plus':
      return <svg {...s}><path d="M12 5v14M5 12h14" /></svg>;
    case 'x':
      return <svg {...s}><path d="M6 6l12 12M18 6L6 18" /></svg>;
    case 'search':
      return <svg {...s}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>;
    case 'wifi':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 18.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM12 13c2 0 3.8.8 5.1 2.1l-1.6 1.6A5 5 0 0 0 12 15.3a5 5 0 0 0-3.5 1.4l-1.6-1.6A7.2 7.2 0 0 1 12 13zm0-4.6c3.3 0 6.3 1.3 8.5 3.5l-1.6 1.6A9.7 9.7 0 0 0 12 10.7a9.7 9.7 0 0 0-6.9 2.8l-1.6-1.6C5.7 9.7 8.7 8.4 12 8.4zM12 4c4.5 0 8.6 1.8 11.6 4.8L22 10.4A14 14 0 0 0 12 6.3a14 14 0 0 0-10 4.1L.4 8.8C3.4 5.8 7.5 4 12 4z" />
        </svg>
      );
    case 'cc':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="5" width="18" height="6" rx="3" />
          <circle cx="8" cy="8" r="1.6" fill="currentColor" />
          <rect x="3" y="13" width="18" height="6" rx="3" />
          <circle cx="16" cy="16" r="1.6" fill="currentColor" />
        </svg>
      );
    case 'play':
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z" /></svg>;
    case 'pause':
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" /></svg>;
    case 'prev':
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M18 6.5v11a.8.8 0 0 1-1.2.7L9 12.7a.8.8 0 0 1 0-1.4l7.8-5.5a.8.8 0 0 1 1.2.7zM6 6h2v12H6z" /></svg>;
    case 'next':
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M6 6.5v11a.8.8 0 0 0 1.2.7l7.8-5.5a.8.8 0 0 0 0-1.4L7.2 5.8A.8.8 0 0 0 6 6.5zM16 6h2v12h-2z" /></svg>;
    case 'arrow':
      return <svg {...s}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case 'sun':
      return <svg {...s}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
    case 'cloud':
      return <svg {...s}><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 1.5A3.3 3.3 0 0 0 7 18z" /></svg>;
    case 'drop':
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5s7 7.6 7 12.5a7 7 0 0 1-14 0C5 10.1 12 2.5 12 2.5z" /></svg>;
    case 'volume':
      return <svg {...s}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></svg>;
    case 'mute':
      return <svg {...s}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" /></svg>;
    case 'expand':
      return <svg {...s}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>;
    case 'waves':
      return <svg {...s}><path d="M2 9c3-3 5-3 8 0s5 3 8 0 3-2 4-1M2 15c3-3 5-3 8 0s5 3 8 0 3-2 4-1" /></svg>;
    case 'shake':
      return <svg {...s}><rect x="7" y="5" width="10" height="14" rx="2" /><path d="M3 9v6M21 9v6" /></svg>;
    case 'tilt':
      return <svg {...s}><path d="M4 16l14-7" /><path d="M4 20h16" /><circle cx="12" cy="12.5" r="1" /></svg>;
    case 'reset':
      return <svg {...s}><path d="M4 11a8 8 0 1 1 2.3 5.7" /><path d="M4 4v7h7" /></svg>;
    case 'film':
      return <svg {...s}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9.5v5l4-2.5z" fill="currentColor" /></svg>;
    case 'drain':
      return <svg {...s}><circle cx="12" cy="12" r="8" /><path d="M12 7a5 5 0 1 1-4.2 2.3" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></svg>;
    case 'cube':
      return <svg {...s}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>;
    case 'gravity':
      return <svg {...s}><path d="M12 4v13M7 12l5 5 5-5" /><path d="M5 20h14" /></svg>;
    case 'level':
      return <svg {...s}><path d="M3 14c3-2 5-2 9 0s6 2 9 0" /><path d="M3 19h18" /><path d="M12 4v6" /></svg>;
    case 'chevron':
      return <svg {...s}><path d="M6 9l6 6 6-6" /></svg>;
    case 'snow':
      return <svg {...s}><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.9 3.3L12 5.4l2.1-2.1M3.5 9.5l2.8-.8-.8-2.8M5.5 18.1l.8-2.8-2.8-.8M14.1 20.7L12 18.6l-2.1 2.1M20.5 14.5l-2.8.8.8 2.8M18.5 5.9l-.8 2.8 2.8.8" /></svg>;
    case 'thaw':
      return <svg {...s}><path d="M12 3s5.5 6 5.5 10a5.5 5.5 0 0 1-11 0C6.5 9 12 3 12 3z" /><path d="M9.6 13.6a2.6 2.6 0 0 0 2.4 2.6" /><path d="M3 20.5h3M18 20.5h3" /></svg>;
    case 'grid':
      return <svg {...s}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>;
    default:
      return null;
  }
}
