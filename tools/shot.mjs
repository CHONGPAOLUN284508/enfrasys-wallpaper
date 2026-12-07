// Full-resolution stills of Aqua OS from headless Chrome (GPU, muted).
//   node tools/shot.mjs <steps.json> <outDir> [query] [WxH]
// steps.json: [{ "eval": "js expression (awaited)" }, { "shot": "name" }, { "wait": 500 }, { "clip": [x,y,w,h], "shot": "name" }]
// The page is opened at http://localhost:4343/?mute&<query> (or <path>?…&mute when query starts with "/")
// with a window of WxH (default 1920x1080). AQUA_PORT picks another dev server port.
// A phone: MOBILE=1 DSF=3 (mobile viewport, touch emulation on, a phone user agent); THROTTLE=4 slows the CPU 4×.
// Touch steps (CDP Input.dispatchTouchEvent, CSS px of the viewport):
//   { "touch": [[x,y], [x,y], …] }   finger down on the first point, one move per later point, then up;
//                                    with "advance": true the engine steps one frame (1/60 s) after each event
//   { "tap": [x,y] }                 down and up on one point (with "advance": true, a frame after each)
//   { "pinch": [[[x1,y1],[x2,y2]], …] } two fingers along paired paths
//   { "viewport": "WxH" }            rotate / resize the emulated screen
//   { "cdp": ["Domain.method", {…}] } any DevTools command, e.g. Emulation.setSafeAreaInsetsOverride or a sensor override
// "touch", "tap" and "pinch" may also be a JS expression (a string) that returns the points.
// tools/phone-test.json (390x844, DSF=3) and tools/tablet-test.json (1024x768, DSF=2) check every gesture.
// SEED=n makes a run repeatable, for comparing two builds pixel for pixel: Math.random is seeded with n, the
// clock on the screen reads 9:41, and requestAnimationFrame never fires, so nothing moves until a step
// switches the engine to its manual clock and advances it (e.g. { "eval": "…manualClock(true); …advance(4)" }).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [stepsFile, outDir, query = 'layout=16x9', size = '1920x1080'] = process.argv.slice(2);
const [vw, vh] = size.split('x').map(Number);
const steps = JSON.parse(fs.readFileSync(stepsFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const port = 9461;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aqua-shot-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist',
  '--mute-audio', `--window-size=${vw},${vh}`, 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = async () => {
  const exited = new Promise((r) => chrome.once('exit', r));
  try { chrome.kill(); } catch {}
  await Promise.race([exited, sleep(3000)]);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
};
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!target) await sleep(100);
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
    }
    if (msg.method === 'Runtime.consoleAPICalled') console.log('[page]', msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Runtime.exceptionThrown') console.log('[page error]', msg.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'evaluate failed');
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  const MOBILE = !!process.env.MOBILE;
  const metrics = (w, h) => send('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: Number(process.env.DSF || 1), mobile: MOBILE,
    ...(MOBILE ? { screenWidth: w, screenHeight: h, screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } } : {}),
  });
  await metrics(vw, vh);
  if (MOBILE) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', platform: 'iPhone' });
  }
  if (process.env.THROTTLE) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) });
  if (process.env.SEED) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      let a = ${Number(process.env.SEED) >>> 0} || 1;
      Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const D = Date, at = new D(2026, 11, 7, 9, 41, 0).getTime();
      globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(at); } static now() { return at; } };
      globalThis.requestAnimationFrame = () => 0;
    })()` });
  }
  const frame = () => evaluate('window.sank.engine.advance(1 / 60)');
  const touch = async (type, pts, adv) => {
    await send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i, radiusX: 4, radiusY: 4, force: 1 })) });
    if (adv) await frame();
  };
  // query may start with a path, e.g. "/aqua.html?layout=16x9"
  const host = `http://localhost:${process.env.AQUA_PORT || 4343}`;
  const url = query.startsWith('/') ? `${host}${query}${query.includes('?') ? '&' : '?'}mute` : `${host}/?mute&${query}`;
  await send('Page.navigate', { url });
  for (let i = 0; i < 200; i++) {
    await sleep(100);
    try { if (await evaluate('return !!((window.aqua && window.aqua.engine && window.aqua.engine.phase === "calm") || (window.sank && window.sank.engine))')) break; } catch {}
  }
  await sleep(400);
  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    if (s.cdp) await send(s.cdp[0], s.cdp[1] || {});
    if (s.viewport) {
      const [w, h] = s.viewport.split('x').map(Number);
      await metrics(w, h);
      await sleep(300);
    }
    if (s.touch) {
      const p = typeof s.touch === 'string' ? await evaluate(s.touch) : s.touch;
      await touch('touchStart', [p[0]], s.advance);
      for (let i = 1; i < p.length; i++) await touch('touchMove', [p[i]], s.advance);
      await touch('touchEnd', [], s.advance);
    }
    if (s.tap) {
      const tp = typeof s.tap === 'string' ? await evaluate(s.tap) : s.tap;
      await touch('touchStart', [tp], s.advance);
      await touch('touchEnd', [], s.advance);
    }
    if (s.pinch) {
      const p = typeof s.pinch === 'string' ? await evaluate(s.pinch) : s.pinch;
      await touch('touchStart', p[0], s.advance);
      for (let i = 1; i < p.length; i++) await touch('touchMove', p[i], s.advance);
      await touch('touchEnd', [], s.advance);
    }
    if (s.eval) {
      const v = await evaluate(s.eval);
      if (v !== undefined) console.log(JSON.stringify(v));
    }
    if (s.shot) {
      const params = { format: 'png' };
      if (s.clip) params.clip = { x: s.clip[0], y: s.clip[1], width: s.clip[2], height: s.clip[3], scale: s.scale ?? 1 };
      const r = await send('Page.captureScreenshot', params);
      const f = path.join(outDir, `${s.shot}.png`);
      fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
      console.log('shot', f);
    }
  }
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await cleanup();
}
