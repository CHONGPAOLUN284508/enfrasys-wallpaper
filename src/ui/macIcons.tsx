import { useId, type ReactNode } from 'react';

/**
 * App icons in the macOS 26/27 style, drawn from scratch as SVG: a rounded
 * superellipse tile (Apple's icon shape is a continuous-curvature square,
 * close to |x|^4 + |y|^4 = 1, rounder since macOS 26), a colour field lit from above, white glyphs
 * that float a little above it with their own soft shadow, a top sheen and
 * a thin specular rim. Everything is on a 100 × 100 grid.
 */

export type MacApp =
  | 'files'
  | 'apps'
  | 'browser'
  | 'messages'
  | 'mail'
  | 'maps'
  | 'photos'
  | 'video'
  | 'calendar'
  | 'notes'
  | 'reminders'
  | 'music'
  | 'studio'
  | 'terminal'
  | 'settings'
  | 'downloads'
  | 'trash'
  | 'folder';

function superellipse(cx: number, cy: number, r: number, n = 5, steps = 120) {
  let d = '';
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = cx + r * Math.sign(c) * Math.abs(c) ** (2 / n);
    const y = cy + r * Math.sign(s) * Math.abs(s) ** (2 / n);
    d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${d}Z`;
}

/** the tile: the shape fills 86% of the icon, as in Apple's grid */
const SQ = superellipse(50, 50, 43, 4.2);

function Tile({
  size,
  top,
  bottom,
  children,
  sheen = 0.28,
  dark = false,
}: {
  size: number;
  top: string;
  bottom: string;
  children?: (id: string) => ReactNode;
  sheen?: number;
  dark?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="mac-icon" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <radialGradient id={`${id}sh`} cx="0.5" cy="-0.05" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity={sheen} />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}rim`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={dark ? 0.55 : 0.9} />
          <stop offset="0.38" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="0.75" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity={dark ? 0.18 : 0.35} />
        </linearGradient>
        <filter id={`${id}gs`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" />
          <feOffset dy="1.6" result="b" />
          <feFlood floodColor="#000" floodOpacity="0.22" />
          <feComposite in2="b" operator="in" />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id={`${id}wg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#eef3fa" />
        </linearGradient>
        <clipPath id={`${id}clip`}>
          <path d={SQ} />
        </clipPath>
      </defs>
      <path d={SQ} fill={`url(#${id}bg)`} />
      <g clipPath={`url(#${id}clip)`}>{children?.(id)}</g>
      <path d={SQ} fill={`url(#${id}sh)`} />
      <path d={SQ} fill="none" stroke={`url(#${id}rim)`} strokeWidth="1.1" />
    </svg>
  );
}

function today() {
  const d = new Date();
  return { dow: d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(), day: d.getDate() };
}

/** a macOS folder: a darker back with its tab, a lighter front, a lit edge */
export function MacFolder({ size = 64, badge }: { size?: number; badge?: 'down' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="mac-icon" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4ea8f5" />
          <stop offset="1" stopColor="#2a86e8" />
        </linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc8ff" />
          <stop offset="0.55" stopColor="#4fb0fb" />
          <stop offset="1" stopColor="#3497f1" />
        </linearGradient>
        <filter id={`${id}s`} x="-20%" y="-20%" width="140%" height="150%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" />
          <feOffset dy="1.8" result="b" />
          <feFlood floodColor="#0a2b55" floodOpacity="0.35" />
          <feComposite in2="b" operator="in" />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${id}s)`}>
        {/* the back and its tab */}
        <path d="M10 25c0-3.3 2.7-6 6-6h20.5c1.9 0 3.6.9 4.8 2.4l3.4 4.3c.6.8 1.5 1.3 2.5 1.3H84c3.3 0 6 2.7 6 6v44c0 3.3-2.7 6-6 6H16c-3.3 0-6-2.7-6-6z" fill={`url(#${id}b)`} />
        {/* paper peeking out */}
        <rect x="15" y="29" width="70" height="40" rx="3" fill="#f4f8ff" opacity="0.92" />
        {/* the front */}
        <path d="M10 39.5c0-3 2.4-5.5 5.5-5.5h69c3 0 5.5 2.5 5.5 5.5V77c0 3.3-2.7 6-6 6H16c-3.3 0-6-2.7-6-6z" fill={`url(#${id}f)`} />
        <path d="M10.8 37.5c.8-2 2.6-3.5 4.7-3.5h69c2.1 0 3.9 1.5 4.7 3.5" fill="none" stroke="#c9ebff" strokeWidth="1.2" opacity="0.9" />
        {badge === 'down' && (
          <g fill="none" stroke="#1f6fc4" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M50 46v22M40 59l10 10 10-10" />
          </g>
        )}
      </g>
    </svg>
  );
}

export function MacIcon({ name, size = 56 }: { name: MacApp; size?: number }) {
  switch (name) {
    case 'files':
      return (
        <Tile size={size} top="#63d2ff" bottom="#1a73ee">
          {(id) => (
            <g filter={`url(#${id}gs)`}>
              <path d="M22 36c0-2.8 2.2-5 5-5h14l5 5h27c2.8 0 5 2.2 5 5v27c0 2.8-2.2 5-5 5H27c-2.8 0-5-2.2-5-5z" fill="#fff" opacity="0.55" />
              <path d="M22 44c0-2.2 1.8-4 4-4h48c2.2 0 4 1.8 4 4v25c0 2.8-2.2 5-5 5H27c-2.8 0-5-2.2-5-5z" fill={`url(#${id}wg)`} />
              <path d="M36 58h28" stroke="#9cc8f5" strokeWidth="3" strokeLinecap="round" />
            </g>
          )}
        </Tile>
      );
    case 'apps': {
      const cols = ['#ff5a5f', '#ff9f0a', '#ffd60a', '#34c759', '#30d5c8', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f'];
      return (
        <Tile size={size} top="#ffffff" bottom="#e4e8ef" sheen={0.1}>
          {(id) => (
            <g filter={`url(#${id}gs)`}>
              {cols.map((c, i) => (
                <rect key={c} x={24 + (i % 3) * 18.5} y={24 + Math.floor(i / 3) * 18.5} width="14" height="14" rx="4.2" fill={c} />
              ))}
            </g>
          )}
        </Tile>
      );
    }
    case 'browser': {
      const ticks = Array.from({ length: 48 }, (_, i) => i);
      return (
        <Tile size={size} top="#ffffff" bottom="#e7ebf1" sheen={0.1}>
          {(id) => (
            <>
              <defs>
                <radialGradient id={`${id}dial`} cx="0.5" cy="0.35" r="0.7">
                  <stop offset="0" stopColor="#3ccbff" />
                  <stop offset="0.7" stopColor="#1083f0" />
                  <stop offset="1" stopColor="#0a5ad0" />
                </radialGradient>
              </defs>
              <circle cx="50" cy="50" r="34" fill={`url(#${id}dial)`} />
              <circle cx="50" cy="50" r="33.4" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.8" />
              {ticks.map((i) => {
                const a = (i / ticks.length) * Math.PI * 2;
                const long = i % 4 === 0;
                const r1 = 30.5;
                const r2 = long ? 25.5 : 27.6;
                return <line key={i} x1={50 + Math.cos(a) * r1} y1={50 + Math.sin(a) * r1} x2={50 + Math.cos(a) * r2} y2={50 + Math.sin(a) * r2} stroke="#fff" strokeOpacity={long ? 0.95 : 0.7} strokeWidth={long ? 1.3 : 0.8} />;
              })}
              <g filter={`url(#${id}gs)`} transform="rotate(42 50 50)">
                <path d="M50 22l4.6 28H45.4z" fill="#ff3b30" />
                <path d="M50 78l-4.6-28h9.2z" fill="#f4f6fa" />
                <circle cx="50" cy="50" r="2.4" fill="#fff" stroke="#c9d2de" strokeWidth="0.6" />
              </g>
            </>
          )}
        </Tile>
      );
    }
    case 'messages':
      return (
        <Tile size={size} top="#7cf07a" bottom="#18b93a">
          {(id) => (
            <path
              filter={`url(#${id}gs)`}
              d="M50 24c16.6 0 30 10.5 30 23.5S66.6 71 50 71c-3.3 0-6.5-.4-9.5-1.2-3.7 3.1-8.8 5.2-14.3 5.6 2.3-2.4 4-5.4 4.7-8.7C23.6 62.4 20 55.5 20 47.5 20 34.5 33.4 24 50 24z"
              fill={`url(#${id}wg)`}
            />
          )}
        </Tile>
      );
    case 'mail':
      return (
        <Tile size={size} top="#4ec4ff" bottom="#0b6ef1">
          {(id) => (
            <g filter={`url(#${id}gs)`}>
              <rect x="19" y="30" width="62" height="42" rx="7" fill={`url(#${id}wg)`} />
              <path d="M21.5 33.5L50 55.5l28.5-22" fill="none" stroke="#a9c9ee" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M21.5 69l20-17M78.5 69l-20-17" fill="none" stroke="#d3e3f6" strokeWidth="1.6" />
            </g>
          )}
        </Tile>
      );
    case 'maps':
      return (
        <Tile size={size} top="#f4f1e8" bottom="#e7e2d4" sheen={0.15}>
          {(id) => (
            <>
              <path d="M0 0h46L30 40 0 52z" fill="#9fdc8f" />
              <path d="M62 0h38v38L76 30z" fill="#a8d8ff" />
              <path d="M0 74l40-12 20 38H0z" fill="#b9e6a4" />
              <path d="M58 100l10-40 32-10v50z" fill="#d6d0c0" />
              <path d="M-4 60L104 26" stroke="#fff" strokeWidth="9" />
              <path d="M-4 60L104 26" stroke="#ffcf3f" strokeWidth="4.5" />
              <path d="M40 -4l16 108" stroke="#fff" strokeWidth="6" />
              <path d="M74 -4L58 104" stroke="#fff" strokeWidth="3.5" opacity="0.8" />
              <g filter={`url(#${id}gs)`}>
                <path d="M50 26c-9.4 0-17 7.4-17 16.6C33 55 50 72 50 72s17-17 17-29.4C67 33.4 59.4 26 50 26z" fill="#ff453a" />
                <path d="M50 26c-9.4 0-17 7.4-17 16.6 0 1.2.2 2.4.5 3.6C36 38 42.4 32 50 32s14 6 16.5 14.2c.3-1.2.5-2.4.5-3.6C67 33.4 59.4 26 50 26z" fill="#fff" opacity="0.25" />
                <circle cx="50" cy="42.5" r="6.2" fill="#fff" />
              </g>
            </>
          )}
        </Tile>
      );
    case 'photos':
      return (
        <Tile size={size} top="#ffffff" bottom="#e9edf3" sheen={0.1}>
          {(id) => (
            <>
              <defs>
                <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#5a8dff" />
                  <stop offset="0.6" stopColor="#ff9fb4" />
                  <stop offset="1" stopColor="#ffd08a" />
                </linearGradient>
              </defs>
              <g filter={`url(#${id}gs)`}>
                <rect x="27" y="22" width="48" height="40" rx="6" fill="#d7dde7" transform="rotate(-8 51 42)" />
                <g transform="rotate(5 50 54)">
                  <rect x="21" y="30" width="58" height="46" rx="7" fill="#fff" />
                  <rect x="25" y="34" width="50" height="38" rx="4.5" fill={`url(#${id}sky)`} />
                  <circle cx="63" cy="45" r="5" fill="#fff4d6" />
                  <path d="M25 66l13-14 9 8 10-12 18 18v1.5c0 2.5-2 4.5-4.5 4.5h-41c-2.5 0-4.5-2-4.5-4.5z" fill="#3f4e86" />
                  <path d="M25 70l15-9 12 6 10-5 13 7v1.5c0 2.5-2 4.5-4.5 4.5h-41c-2.5 0-4.5-2-4.5-4.5z" fill="#2a3566" />
                </g>
              </g>
            </>
          )}
        </Tile>
      );
    case 'video':
      return (
        <Tile size={size} top="#6ee97a" bottom="#15b23a">
          {(id) => (
            <g filter={`url(#${id}gs)`} fill={`url(#${id}wg)`}>
              <rect x="20" y="33" width="42" height="34" rx="8" />
              <path d="M65 45.5l13.4-8.2c1.3-.8 2.6.2 2.6 1.6v22.2c0 1.4-1.3 2.4-2.6 1.6L65 54.5z" />
            </g>
          )}
        </Tile>
      );
    case 'calendar': {
      const { dow, day } = today();
      return (
        <Tile size={size} top="#ffffff" bottom="#eceff4" sheen={0.08}>
          {() => (
            <>
              <text x="50" y="33" textAnchor="middle" fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', sans-serif" fontWeight="600" fontSize="13" letterSpacing="0.5" fill="#ff3b30">
                {dow}
              </text>
              <text x="50" y="76" textAnchor="middle" fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', sans-serif" fontWeight="300" fontSize="46" fill="#1d1d1f">
                {day}
              </text>
            </>
          )}
        </Tile>
      );
    }
    case 'notes':
      return (
        <Tile size={size} top="#ffffff" bottom="#f1f1ee" sheen={0.06}>
          {(id) => (
            <>
              <defs>
                <linearGradient id={`${id}y`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffe36b" />
                  <stop offset="1" stopColor="#ffcc1f" />
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="100" height="30" fill={`url(#${id}y)`} />
              <path d="M7 30h86" stroke="#d9a400" strokeWidth="1.2" strokeDasharray="1.6 2.4" opacity="0.7" />
              {[44, 56, 68, 80].map((y) => (
                <path key={y} d={`M17 ${y}h66`} stroke="#d8d8d3" strokeWidth="1.4" />
              ))}
            </>
          )}
        </Tile>
      );
    case 'reminders':
      return (
        <Tile size={size} top="#ffffff" bottom="#eef0f4" sheen={0.06}>
          {() => (
            <>
              {[
                ['#0a84ff', 32],
                ['#ff453a', 50],
                ['#ff9f0a', 68],
              ].map(([c, y]) => (
                <g key={y as number}>
                  <circle cx="28" cy={y as number} r="6" fill="none" stroke={c as string} strokeWidth="2.6" />
                  <circle cx="28" cy={y as number} r="3" fill={c as string} />
                  <path d={`M41 ${y}h33`} stroke="#d6d8de" strokeWidth="2.4" strokeLinecap="round" />
                </g>
              ))}
            </>
          )}
        </Tile>
      );
    case 'music':
      return (
        <Tile size={size} top="#ff6f86" bottom="#f51f3e">
          {(id) => (
            <path
              filter={`url(#${id}gs)`}
              fill={`url(#${id}wg)`}
              d="M41 30.5l29-6.2c1.6-.3 3 .9 3 2.5v33.4c0 4.6-3.9 8.3-8.7 8.3-3.6 0-6.5-2.3-6.5-5.3 0-3.5 3.4-6.2 7.6-6.2 1.2 0 2.3.2 3.2.6V36.8L44 41.6v26.9c0 4.6-3.9 8.3-8.7 8.3-3.6 0-6.5-2.3-6.5-5.3 0-3.5 3.4-6.2 7.6-6.2 1.2 0 2.3.2 3.2.6V33c0-1.2.8-2.2 1.4-2.5z"
            />
          )}
        </Tile>
      );
    case 'studio':
      return (
        <Tile size={size} top="#b89aff" bottom="#6233ea">
          {(id) => (
            <g filter={`url(#${id}gs)`}>
              <path d="M50 20l17 31-8.5 21h-17L33 51z" fill={`url(#${id}wg)`} />
              <path d="M50 22v22" stroke="#7b55ee" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="50" cy="47" r="4" fill="#7b55ee" />
              <rect x="38" y="74" width="24" height="7" rx="2.5" fill="#fff" opacity="0.92" />
            </g>
          )}
        </Tile>
      );
    case 'terminal':
      return (
        <Tile size={size} top="#4a4a4f" bottom="#1d1d20" sheen={0.2} dark>
          {(id) => (
            <>
              <rect x="16" y="22" width="68" height="56" rx="7" fill="#101012" stroke="#5b5b61" strokeWidth="0.9" />
              <g filter={`url(#${id}gs)`} fill="none" stroke="#f2f2f5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M27 38l9 7.5-9 7.5" />
                <path d="M41 56h15" />
              </g>
            </>
          )}
        </Tile>
      );
    case 'settings': {
      const teeth = Array.from({ length: 12 }, (_, i) => i);
      return (
        <Tile size={size} top="#c7cad1" bottom="#7f838c" sheen={0.3}>
          {(id) => (
            <>
              <defs>
                <radialGradient id={`${id}m`} cx="0.5" cy="0.4" r="0.6">
                  <stop offset="0" stopColor="#5d6168" />
                  <stop offset="1" stopColor="#3a3d42" />
                </radialGradient>
              </defs>
              <g filter={`url(#${id}gs)`}>
                <g fill={`url(#${id}m)`}>
                  {teeth.map((i) => (
                    <rect key={i} x="46.5" y="17" width="7" height="12" rx="2" transform={`rotate(${i * 30} 50 50)`} />
                  ))}
                  <circle cx="50" cy="50" r="25" />
                </g>
                <circle cx="50" cy="50" r="19" fill="#9a9ea6" />
                <circle cx="50" cy="50" r="15.5" fill="#d9dce1" />
                <circle cx="50" cy="50" r="7" fill="#7d8189" />
                <circle cx="50" cy="50" r="3.2" fill="#c9ccd2" />
              </g>
            </>
          )}
        </Tile>
      );
    }
    case 'downloads':
      return <MacFolder size={size} badge="down" />;
    case 'folder':
      return <MacFolder size={size} />;
    case 'trash': {
      const id = 'trash';
      return (
        <svg className="mac-icon" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#d7dbe2" stopOpacity="0.75" />
              <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#c4c9d2" stopOpacity="0.75" />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="89" rx="25" ry="3" fill="#000" opacity="0.18" />
          <path d="M24 22h52l-5 64c-.3 2.3-2.2 4-4.5 4h-33c-2.3 0-4.2-1.7-4.5-4z" fill={`url(#${id}-b)`} stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.2" />
          {[33, 42, 50, 58, 67].map((x) => (
            <path key={x} d={`M${x} 28l${(x - 50) * -0.05} 56`} stroke="#9aa1ad" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
          ))}
          <rect x="21" y="16" width="58" height="8" rx="4" fill="#eef1f5" stroke="#b6bcc6" strokeWidth="0.8" />
          <path d="M24 19h52" stroke="#fff" strokeWidth="1.2" opacity="0.9" />
        </svg>
      );
    }
  }
}
