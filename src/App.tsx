import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Engine } from './engine/Engine';
import { WindowManager, MENU_BAR_H } from './engine/WindowManager';
import { BodyWorld } from './engine/physics/Bodies';
import { Demo } from './engine/Demo';
import { AudioEngine } from './engine/audio/AudioEngine';
import { AquaSite, type SiteArt } from './site/AquaSite';
import { SITE_CSS } from './site/siteCss';
import { ControlPanel, DesktopIcons, Dock, MenuBar, VCursor, WindowChrome, type Controls } from './ui/Desktop';
import { fontsReady, installFonts } from './styles/fonts';
import { makeAlbum, makePhotos, wallpaperUrl } from './art/art';
import type { AppName } from './ui/icons';

const params = new URLSearchParams(location.search);
const MUTE = params.has('mute');
const DEMO = params.has('demo');
const LAYOUT = params.get('layout');
const QUALITY = (params.get('q') as 'high' | 'med' | 'low') || 'high';
const PR = params.get('pr') ? Number(params.get('pr')) : undefined;
const MSAA = params.get('msaa') ? Number(params.get('msaa')) : undefined;
const FIXED: Record<string, [number, number]> = { '16x9': [1920, 1080], '9x16': [1080, 1920], '1x1': [1080, 1080] };
const DOCK_H = 84;

installFonts();
{
  const st = document.createElement('style');
  st.textContent = SITE_CSS;
  document.head.appendChild(st);
}

function stageSize() {
  const fixed = LAYOUT ? FIXED[LAYOUT] : null;
  if (fixed) {
    const scale = Math.min(innerWidth / fixed[0], innerHeight / fixed[1]);
    return { w: fixed[0], h: fixed[1], scale, fixed: true };
  }
  return { w: innerWidth, h: innerHeight, scale: 1, fixed: false };
}

function siteLayout(W: number, H: number) {
  const a = W / H;
  const layout = a >= 1.55 ? 'wide' : a >= 1.0 ? 'compact' : 'portrait';
  const base = layout === 'wide' ? [1536, 757] : layout === 'compact' ? [1000, 787] : [950, 1364];
  const unit = Math.min(W / base[0], H / base[1]);
  return { layout, unit };
}

declare global {
  interface Window {
    aqua: unknown;
  }
}

export function App() {
  const vpRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const siteRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const wmRef = useRef<WindowManager | null>(null);
  const demoRef = useRef<Demo | null>(null);

  const [stage] = useState(stageSize);
  const [art, setArt] = useState<SiteArt>({});
  const [phase, setPhase] = useState('loading');
  const [playing, setPlaying] = useState(false);
  const [trash, setTrash] = useState({ fill: 0, hot: false, bubbles: 0 });
  const [demo, setDemo] = useState(false);
  const [controls, setControls] = useState<Controls>({ sound: !MUTE, tilt: false, level: 0.56, gravity: 1 });

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    let disposed = false;
    const stageEl = stageRef.current!;
    const win = winRef.current!;
    const site = siteRef.current!;
    const wm = new WindowManager(win, stageEl);
    wmRef.current = wm;
    wm.chromeH = 82;
    let st = stageSize();
    const fit = () => {
      st = stageSize();
      stageEl.style.width = `${st.w}px`;
      stageEl.style.height = `${st.h}px`;
      if (st.fixed) {
        const vw = innerWidth;
        const vh = innerHeight;
        stageEl.style.transform = `translate(${(vw - st.w * st.scale) / 2}px, ${(vh - st.h * st.scale) / 2}px) scale(${st.scale})`;
      } else stageEl.style.transform = 'none';
      wm.setStage(st.w, st.h, st.scale, DOCK_H);
    };
    fit();
    wm.place(wm.defaultRect());

    // the site scales with its window
    let lastKey = '';
    let prepTimer = 0;
    const layoutSite = () => {
      const { layout, unit } = siteLayout(wm.contentW, Math.max(1, wm.contentH));
      const key = `${layout}:${unit.toFixed(4)}`;
      if (key === lastKey) return;
      lastKey = key;
      site.classList.remove('aq-wide', 'aq-compact', 'aq-portrait');
      site.classList.add(`aq-${layout}`);
      site.style.setProperty('--u', unit.toFixed(4));
      const content = contentRef.current!;
      content.style.height = `${Math.max(0, wm.h - wm.chromeH)}px`;
      clearTimeout(prepTimer);
      prepTimer = window.setTimeout(() => {
        const e = engineRef.current;
        if (e && e.phase === 'calm') void e.prepare();
      }, 450);
    };
    wm.onChange = () => {
      contentRef.current!.style.height = `${Math.max(0, wm.h - wm.chromeH)}px`;
      layoutSite();
    };
    layoutSite();

    const onResize = () => {
      fit();
      if (wm.state === 'normal' && !st.fixed) wm.place(wm.defaultRect());
      layoutSite();
    };
    window.addEventListener('resize', onResize);

    (async () => {
      await fontsReady();
      await BodyWorld.init();
      if (disposed) return;
      const maxW = st.fixed ? st.w : Math.max(innerWidth, screen.availWidth || 0);
      const maxH = st.fixed ? st.h : Math.max(innerHeight, screen.availHeight || 0);
      const engine = new Engine(wm, contentRef.current!, site, canvasRef.current!, maxW, maxH - MENU_BAR_H, MUTE, QUALITY, PR, MSAA);
      engineRef.current = engine;
      engine.audio.setEnabled(!MUTE);
      if (st.h > st.w) engine.setFill(0.62);
      engine.on((ev, d) => {
        if (ev === 'phase') setPhase(d as string);
        if (ev === 'music') setPlaying(!!d);
        if (ev === 'trashHover') setTrash((t) => ({ ...t, hot: !!d }));
        if (ev === 'trash') setTrash((t) => ({ fill: Math.min(1, t.fill + 0.34), hot: false, bubbles: t.bubbles + 1 }));
        if (ev === 'restored') setTrash((t) => ({ ...t, fill: 0 }));
      });
      engine.trashRect = () => dockRef.current?.querySelector('[data-app="trash"]')?.getBoundingClientRect() ?? null;

      // pictures: photo prints, album cover, 3D renders of the knob and sculpture
      const u = parseFloat(site.style.getPropertyValue('--u')) || 1;
      const photos = await makePhotos();
      const album = makeAlbum();
      const prev = engine.objectPreviews(Math.round(46 * u), Math.round(178 * u));
      if (disposed) return;
      setArt({ photos, album, knob: prev.knob, sculpture: prev.sculpture });
      // let React paint the images, then build the 3D pieces
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await Promise.all(Array.from(site.querySelectorAll('img')).map((i) => i.decode().catch(() => undefined)));
      await engine.prepare(true);
      engine.start();
      const demoCtl = new Demo(engine, wm, cursorRef.current!, stageEl);
      demoRef.current = demoCtl;
      window.aqua = {
        engine,
        wm,
        demo: demoCtl,
        state: () => engine.debugState(),
        audioSelfTest: () => AudioEngine.selfTest(),
      };
      if (DEMO) {
        setDemo(true);
        demoCtl.start(true);
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      engineRef.current?.stop();
    };
  }, []);

  // ---------------------------------------------------------------- window dragging
  useEffect(() => {
    const win = winRef.current!;
    const chromeEls = Array.from(win.querySelectorAll<HTMLElement>('.win-drag'));
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-nodrag]') || t.closest('button')) return;
      engineRef.current?.audio.unlock();
      const wm = wmRef.current;
      if (!wm) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      wm.beginDrag(e.clientX, e.clientY, e.altKey || wm.tiltMode);
      win.classList.add('dragging');
    };
    const move = (e: PointerEvent) => wmRef.current?.moveDrag(e.clientX, e.clientY);
    const up = () => {
      wmRef.current?.endDrag();
      win.classList.remove('dragging');
    };
    const dbl = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-nodrag]') || t.closest('.tab') || t.closest('button')) return;
      wmRef.current?.toggleMaximize();
    };
    for (const el of chromeEls) {
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('dblclick', dbl);
    }
    // the aquarium: grab, throw, stir
    const content = contentRef.current!;
    const cdown = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (eng.pointerDown(e.clientX, e.clientY)) content.setPointerCapture(e.pointerId);
    };
    const cmove = (e: PointerEvent) => engineRef.current?.pointerMove(e.clientX, e.clientY);
    const cup = (e: PointerEvent) => engineRef.current?.pointerUp(e.clientX, e.clientY);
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
    return () => {
      for (const el of chromeEls) {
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
    };
  }, []);

  // ---------------------------------------------------------------- actions
  const dockCenter = useCallback((name: string) => {
    const wm = wmRef.current!;
    const el = dockRef.current?.querySelector<HTMLElement>(`[data-app="${name}"]`);
    const s = stageRef.current!.getBoundingClientRect();
    if (!el) return { x: wm.stageW / 2, y: wm.stageH - 40 };
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - s.left) / wm.stageScale, y: (r.top + r.height / 2 - s.top) / wm.stageScale };
  }, []);

  const shake = useCallback(() => {
    const wm = wmRef.current!;
    const x0 = wm.x;
    const tl = gsap.timeline();
    const amps = [150, -150, 135, -120, 100, -80, 55, -30, 0];
    amps.forEach((a, i) => tl.to(wm, { x: x0 + a, duration: i === 0 ? 0.16 : 0.24, ease: 'sine.inOut', onUpdate: () => wm.apply() }));
    wm.setTimeline(tl);
  }, []);

  const act = useCallback(
    (a: string) => {
      const e = engineRef.current;
      if (!e) return;
      e.audio.unlock();
      if (a === 'tsunami') void e.tsunami();
      if (a === 'shake') shake();
      if (a === 'drain') e.drainAndRestore();
      if (a === 'add') e.addObject();
      if (a === 'reset') {
        demoRef.current?.stop();
        setDemo(false);
        e.reset();
        const wm = wmRef.current!;
        if (wm.state === 'normal') wm.animateTo({ ...wm.defaultRect(), angle: 0, duration: 0.6, ease: 'power3.inOut' });
      }
      if (a === 'demo') {
        const run = () => {
          setDemo(true);
          demoRef.current!.onEnd = () => setDemo(false);
          demoRef.current!.start(DEMO);
        };
        if (e.phase !== 'calm') {
          e.reset();
          const off = e.on((ev) => {
            if (ev === 'restored') {
              off();
              setTimeout(run, 400);
            }
          });
        } else run();
      }
      if (a === 'fullscreen') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.();
      }
    },
    [shake],
  );

  const setC = useCallback((p: Partial<Controls>) => {
    setControls((c) => {
      const n = { ...c, ...p };
      const e = engineRef.current;
      const wm = wmRef.current;
      if (e) {
        e.audio.setEnabled(n.sound && !MUTE);
        e.setFill(n.level);
        e.gravityScale = n.gravity;
        if (p.sound) e.audio.unlock();
      }
      if (wm) wm.tiltMode = n.tilt;
      return n;
    });
  }, []);

  const onApp = useCallback(
    (name: AppName, el: HTMLElement) => {
      const wm = wmRef.current;
      if (!wm) return;
      if (name === 'wave' && (wm.state === 'minimized' || wm.state === 'closed')) {
        wm.restoreFromDock(dockCenter('wave'));
        return;
      }
      el.classList.remove('bounce');
      void el.offsetWidth;
      el.classList.add('bounce');
    },
    [dockCenter],
  );

  return (
    <div className="viewport" ref={vpRef} style={demo ? { cursor: 'none' } : undefined}>
      <div className={`stage${stage.fixed ? ' fixed' : ''}`} ref={stageRef} style={{ width: stage.w, height: stage.h }}>
        <div className="wallpaper" style={{ backgroundImage: `url(${wallpaperUrl})` }} />
        <MenuBar />
        {stage.w / stage.h >= 1.25 && <DesktopIcons thumb={art.photos?.[1]} />}
        <div className="win" ref={winRef}>
          <WindowChrome
            onClose={() => wmRef.current?.close(dockCenter('wave'))}
            onMin={() => wmRef.current?.minimize(dockCenter('wave'))}
            onMax={() => wmRef.current?.toggleMaximize()}
          />
          <div className="win-content" ref={contentRef}>
            <AquaSite
              ref={siteRef}
              layout="wide"
              unit={1}
              art={art}
              playing={playing}
              onBreak={() => void engineRef.current?.tsunami()}
              onPlay={() => engineRef.current?.toggleMusic()}
            />
            <canvas ref={canvasRef} className="aq-gl" />
          </div>
        </div>
        <Dock onApp={onApp} trashFill={trash.fill} trashHot={trash.hot} bubbleKey={trash.bubbles} dockRef={dockRef} />
        <ControlPanel hidden={demo || phase === 'loading'} c={controls} set={setC} act={act} phase={phase} startMin={stage.w / stage.h < 1.25} />
        <VCursor cref={cursorRef} />
      </div>
    </div>
  );
}
