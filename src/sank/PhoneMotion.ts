import gsap from 'gsap';
import type { WindowManager } from '../engine/WindowManager';

/** iOS asks before a page may feel the phone move */
type MotionPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

export type MotionState = 'unavailable' | 'ask' | 'asking' | 'on' | 'denied';

/**
 * A phone's own motion, for a page that fills the screen: the phone is the
 * window, so its acceleration pushes the water and strains the ice exactly
 * as dragging or shaking the window does on a desktop (WindowManager.feelDevice).
 *
 * It listens to `devicemotion` (any event: a dispatched DeviceMotionEvent
 * from a capture works like a real one, isTrusted is not checked) and turns
 * the device's axes into the screen's for the way the phone is held. Units:
 * m/s² in, stage px/s² out, at the engine's own scale (its gravity is 9.81 m/s²),
 * so the water feels the phone's real acceleration.
 */
export class PhoneMotion {
  state: MotionState;
  onChange: ((s: MotionState) => void) | null = null;
  /** stage px/s² per m/s² */
  scale: number;
  private gravity = { x: 0, y: 0, z: 0, set: false };
  private tween: gsap.core.Tween | null = null;

  constructor(
    private wm: WindowManager,
    g: number,
  ) {
    this.scale = g / 9.81;
    const DM = (window as unknown as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;
    this.state = !DM ? 'unavailable' : typeof DM.requestPermission === 'function' ? 'ask' : 'on';
    window.addEventListener('devicemotion', this.onMotion);
  }

  dispose() {
    window.removeEventListener('devicemotion', this.onMotion);
    this.tween?.kill();
  }

  private set(s: MotionState) {
    if (s === this.state) return;
    this.state = s;
    this.onChange?.(s);
  }

  /**
   * iOS: ask to feel the phone move. Call it from a tap (it must run inside
   * the user's gesture); elsewhere it resolves at once.
   */
  request(): Promise<boolean> {
    const DM = (window as unknown as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;
    if (this.state !== 'ask' || !DM?.requestPermission) return Promise.resolve(this.state === 'on');
    this.set('asking');
    return DM.requestPermission()
      .then((r) => {
        this.set(r === 'granted' ? 'on' : 'denied');
        return r === 'granted';
      })
      .catch(() => {
        // not from a gesture after all: ask again on the next one
        this.set('ask');
        return false;
      });
  }

  private onMotion = (e: DeviceMotionEvent) => {
    let x: number;
    let y: number;
    const a = e.acceleration;
    if (a && a.x !== null && a.y !== null) {
      x = a.x;
      y = a.y ?? 0;
    } else {
      // only with gravity (some phones): take a slow average of it away
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null) return;
      const gz = g.z ?? 0;
      const G = this.gravity;
      if (!G.set) Object.assign(G, { x: g.x, y: g.y, z: gz, set: true });
      G.x += (g.x - G.x) * 0.08;
      G.y += (g.y - G.y) * 0.08;
      G.z += (gz - G.z) * 0.08;
      x = g.x - G.x;
      y = g.y - G.y;
    }
    if (this.state === 'ask' || this.state === 'asking') this.set('on');
    this.feel(x, y);
  };

  /**
   * The phone's acceleration in its own axes (m/s²: x to the right of the
   * screen held upright, y up toward its top), as devicemotion gives it.
   */
  feel(x: number, y: number) {
    const lim = 40;
    x = Math.max(-lim, Math.min(lim, x));
    y = Math.max(-lim, Math.min(lim, y));
    // the screen turned by `angle` (90: on its side, its top to the left)
    const o = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
    const r = (o * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const sx = x * c - y * s;
    const syUp = x * s + y * c;
    this.wm.feelDevice(sx * this.scale, -syUp * this.scale);
  }

  /**
   * Shake the phone for the page (the menu's Shake, and the API): a few
   * seconds of side-to-side acceleration through the same path, on the
   * engine's clock. `strength` m/s² at its peak, about 3 shakes a second.
   */
  shake(seconds = 1.4, strength = 16) {
    this.tween?.kill();
    const p = { t: 0 };
    this.tween = gsap.to(p, {
      t: seconds,
      duration: seconds,
      ease: 'none',
      onUpdate: () => {
        const env = Math.min(1, p.t / 0.15, (seconds - p.t) / 0.25);
        const w = 2 * Math.PI * 3.2 * p.t;
        this.feel(strength * env * Math.sin(w), strength * 0.25 * env * Math.sin(w * 0.5 + 0.7));
      },
    });
  }
}
