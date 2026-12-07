import { forwardRef, type JSX } from 'react';
import { AppIcon, Glyph } from '../ui/icons';

/**
 * The AQUA site shown in the browser window. Every piece that breaks loose
 * in the flood carries its physical description in data attributes:
 *   data-phys    glyph | text | plate | object
 *   data-mat     porcelain | glass | ivory | icon | tealglass | photo | metal | crystal | clear
 *   data-density relative to water
 *   data-layer   back | front (two depth layers that pass in front of each other)
 *   data-depth   thickness in px at u = 1
 */

export interface SiteArt {
  sculpture?: string;
  knob?: string;
  album?: string;
  photos?: string[];
}

type PhysProps = {
  'data-phys': string;
  'data-mat': string;
  'data-density': number;
  'data-layer': 'far' | 'back' | 'mid' | 'front';
  'data-depth': number;
  'data-id': string;
};

const phys = (id: string, kind: string, mat: string, density: number, layer: 'far' | 'back' | 'mid' | 'front', depth: number): PhysProps => ({
  'data-phys': kind,
  'data-mat': mat,
  'data-density': density,
  'data-layer': layer,
  'data-depth': depth,
  'data-id': id,
});

const CHART = [34, 38, 36, 44, 49, 46, 55, 61, 57, 66, 72, 69, 77, 84, 81, 90];

function chartPath(close: boolean) {
  const w = 400;
  const h = 120;
  const pts = CHART.map((v, i) => [(i / (CHART.length - 1)) * w, h - (v / 100) * h * 0.92]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  if (close) d += ` L${w},${h} L0,${h} Z`;
  return d;
}

function Letters({ text, italic, prefix }: { text: string; italic?: boolean; prefix: string }) {
  const out: JSX.Element[] = [];
  [...text].forEach((ch, i) => {
    if (ch === ' ') {
      out.push(<span key={`s${i}`}> </span>);
      return;
    }
    out.push(
      <span key={i} className={`aq-ch${italic ? ' aq-it' : ''}`} {...phys(`${prefix}${i}`, 'glyph', 'porcelain', 0.6, 'mid', 30)}>
        {ch}
        <i className="aq-bl" />
      </span>,
    );
  });
  return <>{out}</>;
}

export const AquaSite = forwardRef<HTMLDivElement, { layout: string; unit: number; art: SiteArt; playing: boolean; onBreak: () => void; onPlay: () => void }>(
  function AquaSite({ layout, unit, art, playing, onBreak, onPlay }, ref) {
    const photos = art.photos ?? [];
    return (
      <div ref={ref} className={`aq-site aq-vars aq-${layout}`} style={{ ['--u' as string]: unit }}>
        <div className="aq-bg" />
        <header className="aq-nav">
          <div className="aq-logo" {...phys('logo', 'plate', 'clear', 0.5, 'front', 8)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <defs>
                <linearGradient id="aq-logo-g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#bfeee8" />
                  <stop offset="1" stopColor="#3f8fa0" />
                </linearGradient>
              </defs>
              <path d="M12 2.2s7.2 7.8 7.2 12.8a7.2 7.2 0 0 1-14.4 0C4.8 10 12 2.2 12 2.2z" fill="url(#aq-logo-g)" />
              <path d="M8.6 15.4c.9 1.5 2.1 2.2 3.8 2.3" stroke="#fff" strokeOpacity=".75" strokeWidth="1.3" fill="none" strokeLinecap="round" />
            </svg>
            <span>AQUA</span>
          </div>
          <nav className="aq-links">
            {['Work', 'Studio', 'Journal', 'Contact'].map((l) => (
              <span key={l} className="aq-link" {...phys(`nav-${l}`, 'text', 'porcelain', 0.55, 'front', 6)}>
                {l}
              </span>
            ))}
            <span className="aq-pill" {...phys('pill', 'plate', 'glass', 0.6, 'front', 10)}>
              Start a project
            </span>
          </nav>
        </header>

        <main className="aq-main">
          <section className="aq-hero">
            <div className="aq-eyebrow" {...phys('eyebrow', 'plate', 'glass', 0.6, 'front', 8)}>
              <span className="aq-dot" />
              Creative technology studio
            </div>
            <h1 className="aq-h1" aria-label="Design in Motion.">
              <span className="aq-line">
                <Letters text="Design in" prefix="h1-" />
              </span>
              <span className="aq-line">
                <Letters text="Motion." italic prefix="h2-" />
              </span>
            </h1>
            <p className="aq-sub">
              <span className="aq-word" {...phys('w1', 'text', 'porcelain', 0.6, 'front', 8)}>
                An interface
              </span>{' '}
              <span className="aq-word" {...phys('w2', 'text', 'porcelain', 0.6, 'front', 8)}>
                that refuses
              </span>{' '}
              <span className="aq-word" {...phys('w3', 'text', 'porcelain', 0.6, 'front', 8)}>
                to stay still.
              </span>
            </p>
            <div className="aq-cta">
              <button className="aq-btn" onClick={onBreak} {...phys('btn', 'plate', 'ivory', 0.45, 'front', 18)}>
                Break the rules.
                <span className="aq-btn-i">
                  <Glyph name="arrow" />
                </span>
              </button>
              <span className="aq-hint" {...phys('hint', 'text', 'porcelain', 0.6, 'front', 4)}>
                Some interfaces are meant to be shaken.
              </span>
            </div>
            <div className="aq-kit">
              <div className="aq-toggle" {...phys('toggle', 'plate', 'tealglass', 0.5, 'front', 14)}>
                <i />
              </div>
              <div className="aq-swatches" {...phys('swatches', 'plate', 'glass', 0.55, 'front', 10)}>
                <span className="aq-sw" style={{ background: '#efe9de' }} />
                <span className="aq-sw" style={{ background: '#6fc3bb' }} />
                <span className="aq-sw" style={{ background: '#1d4b6e' }} />
              </div>
              <div className="aq-chip" {...phys('chip', 'plate', 'glass', 0.55, 'front', 9)}>
                <b>v2.6</b> Fluid
              </div>
              <div className="aq-knob" {...phys('knob', 'object', 'metal', 3.4, 'front', 24)}>
                {art.knob && <img src={art.knob} alt="" />}
              </div>
              <div className="aq-apps">
                {(['studio', 'music', 'photos', 'notes'] as const).map((a) => (
                  <div key={a} className="aq-app" {...phys(`app-${a}`, 'plate', 'icon', 0.3, 'front', 12)}>
                    <AppIcon name={a} size={40} uid="-site" />
                  </div>
                ))}
              </div>
            </div>
          </section>

          <aside className="aq-bento">
            <div className="aq-card aq-chart" {...phys('chart', 'plate', 'glass', 0.8, 'back', 22)}>
              <div className="aq-row">
                <span className="aq-k">Performance</span>
                <span className="aq-delta">+38.2%</span>
              </div>
              <div className="aq-row" style={{ marginTop: 'calc(var(--u) * 10px)', justifyContent: 'flex-start', gap: 'calc(var(--u) * 12px)' }}>
                <span className="aq-big">60 fps</span>
              </div>
              <svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="aq-chart-g" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#6fc3bb" stopOpacity=".32" />
                    <stop offset="1" stopColor="#6fc3bb" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[30, 60, 90].map((y) => (
                  <path key={y} d={`M0 ${y}H400`} stroke="rgba(239,233,222,.07)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                ))}
                <path d={chartPath(true)} fill="url(#aq-chart-g)" />
                <path d={chartPath(false)} fill="none" stroke="#7fd0c7" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
            <div className="aq-card aq-weather" {...phys('weather', 'plate', 'glass', 0.82, 'back', 22)}>
              <div className="aq-row">
                <span className="aq-k">Lisbon</span>
                <Glyph name="sun" size={16} />
              </div>
              <div className="aq-temp">18°</div>
              <div className="aq-cond">Clear · H 21° L 13°</div>
              <div className="aq-fc">
                {[
                  ['14h', 'sun', '19°'],
                  ['16h', 'sun', '21°'],
                  ['18h', 'cloud', '18°'],
                  ['20h', 'cloud', '16°'],
                ].map(([t, ic, v]) => (
                  <div key={t}>
                    <span>{t}</span>
                    <Glyph name={ic} />
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="aq-card aq-music" {...phys('music', 'plate', 'glass', 1.06, 'back', 22)}>
              <div className="aq-music-in">
                <div className="aq-art">{art.album && <img src={art.album} alt="" />}</div>
                <div>
                  <div className="aq-k">Now playing</div>
                  <div className="aq-track" style={{ marginTop: 'calc(var(--u) * 6px)' }}>
                    Tidal Memory
                  </div>
                  <div className="aq-artist">Aqua Ensemble</div>
                </div>
              </div>
              <div className="aq-bar">
                <i />
              </div>
              <div className="aq-times">
                <span>0:48</span>
                <span>3:12</span>
              </div>
              <div className="aq-ctrl">
                <button aria-label="Previous">
                  <Glyph name="prev" />
                </button>
                <button className="aq-play" aria-label={playing ? 'Pause' : 'Play'} onClick={onPlay} data-play="1">
                  <Glyph name={playing ? 'pause' : 'play'} />
                </button>
                <button aria-label="Next">
                  <Glyph name="next" />
                </button>
              </div>
            </div>
            <div className="aq-card aq-sculpt" {...phys('sculpt-card', 'plate', 'glass', 1.1, 'back', 22)}>
              <div className="aq-k">Object 03</div>
              <div className="aq-sculpt-img" {...phys('sculpture', 'object', 'crystal', 2.3, 'front', 120)}>
                {art.sculpture && <img src={art.sculpture} alt="" style={{ width: '100%', height: '100%', display: 'block' }} />}
              </div>
              <div className="aq-sculpt-cap">
                <span>
                  <b>Undertow</b> · blown glass
                </span>
                <span>2026</span>
              </div>
            </div>
            {[0, 1, 2].map((i) => (
              <div key={i} className={`aq-photo aq-photo-${i + 1}`} {...phys(`photo-${i}`, 'plate', 'photo', 1.12, 'far', 6)}>
                {photos[i] && <img src={photos[i]} alt="" />}
                <span>{['Peaks', 'Still water', 'Cloudline'][i]}</span>
              </div>
            ))}
          </aside>
        </main>

        <footer className="aq-foot">
          <span {...phys('foot-l', 'text', 'porcelain', 0.6, 'front', 4)}>© 2026 Aqua Studio · Lisbon</span>
          <span {...phys('foot-r', 'text', 'porcelain', 0.6, 'front', 4)}>38.72° N · 9.14° W</span>
        </footer>
      </div>
    );
  },
);
