import gsap from 'gsap';
import type { Engine } from './Engine';
import type { WindowManager } from './WindowManager';

/**
 * The 20-second film, performed live: a virtual cursor clicks "Break the
 * rules.", drags and shakes the real window (the water responds to that
 * motion through the same physics), throws a card, says hello to the fish,
 * pulls the drain and the page rebuilds itself. Loops seamlessly.
 *
 *  0–2   ordinary desktop          11–14  grab a card, throw it in
 *  2–4   click "Break the rules."  14–17  the ecosystem, the orange fish
 *  4–7   the flood                 17–20  drain, rebuild, back to start
 *  7–11  drag and shake the window
 */
export class Demo {
  engine: Engine;
  wm: WindowManager;
  cursor: HTMLElement;
  stage: HTMLElement;
  tl: gsap.core.Timeline | null = null;
  running = false;
  private cur = { x: 0, y: 0 };
  onEnd: (() => void) | null = null;

  constructor(engine: Engine, wm: WindowManager, cursor: HTMLElement, stage: HTMLElement) {
    this.engine = engine;
    this.wm = wm;
    this.cursor = cursor;
    this.stage = stage;
  }

  private place() {
    this.cursor.style.transform = `translate3d(${this.cur.x}px, ${this.cur.y}px, 0)`;
  }

  private toClient(x: number, y: number) {
    const r = this.stage.getBoundingClientRect();
    return { x: r.left + x * this.wm.stageScale, y: r.top + y * this.wm.stageScale };
  }

  /** stage position of an element's centre */
  private center(sel: string, root: ParentNode = document) {
    const el = root.querySelector<HTMLElement>(sel);
    if (!el) return { x: this.wm.stageW / 2, y: this.wm.stageH / 2 };
    const r = el.getBoundingClientRect();
    const s = this.stage.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - s.left) / this.wm.stageScale, y: (r.top + r.height / 2 - s.top) / this.wm.stageScale };
  }

  private press() {
    this.cursor.classList.remove('down');
    void this.cursor.offsetWidth;
    this.cursor.classList.add('down');
  }

  private moveTo(tl: gsap.core.Timeline, at: number, to: () => { x: number; y: number }, dur: number, ease = 'power2.inOut') {
    const st = { from: { x: 0, y: 0 }, target: { x: 0, y: 0 }, ready: false };
    const p = { t: 0 };
    const ez = gsap.parseEase(ease);
    // the path is resolved when the move begins (pieces and windows move)
    tl.call(
      () => {
        st.from = { x: this.cur.x, y: this.cur.y };
        st.target = to();
        st.ready = true;
      },
      [],
      at,
    );
    tl.to(
      p,
      {
        t: 1,
        duration: dur,
        ease: 'none',
        onUpdate: () => {
          if (!st.ready) return;
          const t = ez(p.t);
          const { from, target } = st;
          // a slightly curved, human path
          const bow = Math.sin(t * Math.PI) * Math.min(60, Math.hypot(target.x - from.x, target.y - from.y) * 0.08);
          this.cur.x = from.x + (target.x - from.x) * t;
          this.cur.y = from.y + (target.y - from.y) * t - bow;
          this.place();
          if (this.engine.isFlooded()) {
            const c = this.toClient(this.cur.x, this.cur.y);
            this.engine.pointerMove(c.x, c.y);
          }
        },
      },
      at,
    );
  }

  start(loop = true) {
    this.stop();
    this.running = true;
    this.cursor.classList.add('on');
    const wm = this.wm;
    const e = this.engine;
    const home = wm.defaultRect();
    if (wm.state !== 'normal' || Math.abs(wm.x - home.x) > 1 || Math.abs(wm.y - home.y) > 1 || Math.abs(wm.angle) > 0.001) {
      wm.killTween();
      wm.state = 'normal';
      wm.angle = 0;
      wm.place(home);
    }
    this.cur = { x: wm.stageW * 0.8, y: wm.stageH * 0.84 };
    this.place();
    const tl = gsap.timeline({
      onComplete: () => {
        this.running = false;
        if (loop) this.start(true);
        else {
          this.cursor.classList.remove('on');
          this.onEnd?.();
        }
      },
    });
    this.tl = tl;

    // 0–2.6: the cursor finds the button
    this.moveTo(tl, 0.5, () => this.center('.aq-btn'), 1.9);
    tl.call(() => this.press(), [], 2.55);
    tl.call(() => void e.tsunami(true), [], 2.65);

    // 7–11: drag and shake the window by its title bar
    const grip = () => ({ x: wm.x + wm.w * 0.56, y: wm.y + 20 });
    this.moveTo(tl, 6.5, grip, 0.7);
    const x0 = { v: 0, y: 0 };
    tl.call(
      () => {
        x0.v = wm.x;
        x0.y = wm.y;
        this.press();
      },
      [],
      7.25,
    );
    const follow = () => {
      wm.apply();
      const g = { x: wm.x + wm.w * 0.56, y: wm.y + 20 };
      this.cur.x = g.x;
      this.cur.y = g.y;
      this.place();
    };
    const W = (dx: number, dy: number, dur: number, ease: string, at?: number) =>
      tl.to(wm, { x: () => x0.v + dx, y: () => x0.y + dy, duration: dur, ease, onUpdate: follow }, at);
    W(150, -24, 0.5, 'power2.inOut', 7.3);
    W(-170, 10, 0.26, 'sine.inOut');
    W(170, -10, 0.26, 'sine.inOut');
    W(-170, 14, 0.26, 'sine.inOut');
    W(160, -8, 0.26, 'sine.inOut');
    W(-150, 0, 0.28, 'sine.inOut');
    W(210, -40, 0.55, 'power3.in');
    W(210, -40, 0.45, 'none');
    W(0, 0, 0.75, 'power2.inOut');

    // 11–13.3: grab a card that floats, lift it and throw it back in
    let pick = { x: 0, y: 0 };
    const findCard = () => {
      const bodies = e.world.bodies.filter((b) => b.released && (b.spec.id === 'weather' || b.spec.id === 'music' || b.spec.id === 'chart'));
      const b = bodies.sort((a, b2) => b2.y - a.y)[0] ?? e.world.bodies[0];
      if (!b) return { x: wm.x + wm.w / 2, y: wm.y + wm.h / 2 };
      const s = wm.contentToStage(b.x, e.H - b.y);
      pick = s;
      return s;
    };
    this.moveTo(tl, 10.95, findCard, 0.6);
    tl.call(
      () => {
        this.press();
        const c = this.toClient(this.cur.x, this.cur.y);
        e.pointerDown(c.x, c.y);
      },
      [],
      11.6,
    );
    this.moveTo(tl, 11.65, () => ({ x: pick.x - 60, y: wm.y + wm.chromeH + 60 }), 0.7, 'power2.out');
    this.moveTo(tl, 12.4, () => ({ x: pick.x + 140, y: wm.y + wm.chromeH + 90 }), 0.55, 'sine.inOut');
    this.moveTo(tl, 12.98, () => ({ x: pick.x - 120, y: wm.y + wm.chromeH + wm.contentH * 0.62 }), 0.16, 'power2.in');
    tl.call(
      () => {
        const c = this.toClient(this.cur.x, this.cur.y);
        e.pointerUp(c.x, c.y);
      },
      [],
      13.15,
    );

    // 13.3–17: drift into the water; the orange fish comes over
    this.moveTo(tl, 13.4, () => wm.contentToStage(e.W * 0.36, e.H * 0.72), 1.1);
    this.moveTo(tl, 14.6, () => wm.contentToStage(e.W * 0.44, e.H * 0.74), 1.2, 'sine.inOut');

    // 17–20: open the drain; the page rebuilds itself
    this.moveTo(tl, 15.85, () => wm.contentToStage(e.eco.drainX, e.H - e.floorBase - 6), 0.5);
    tl.call(
      () => {
        this.press();
        e.drainAndRestore(true);
      },
      [],
      16.4,
    );
    this.moveTo(tl, 16.9, () => ({ x: wm.stageW * 0.8, y: wm.stageH * 0.84 }), 2.4, 'power2.inOut');
    tl.to({}, { duration: 0.01 }, 20.0);
  }

  stop() {
    this.tl?.kill();
    this.tl = null;
    this.running = false;
    this.cursor.classList.remove('on');
  }
}
