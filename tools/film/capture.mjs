// Frame-exact capture of the promo film: headless Chrome (GPU, muted), the
// director (director.js) stepping the page one 60 fps frame at a time, each
// frame piped into ffmpeg as it is captured. Nothing plays and nothing is
// timed in real time, so every frame is what the clock says it is.
//   node tools/film/capture.mjs <out.mp4> [--dsf 2] [--pr 2.6] [--step 1] [--from 0] [--to frames] [--crf 12]
//   --step 2 keeps every 2nd frame (a quick 30 fps preview); --dsf 1 captures 1920x1080.
// Writes <out>.log.json with the director's event log (clicks, throws, splashes) for the sound.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const out = args[0];
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const dsf = opt('dsf', 2);
const pr = opt('pr', 2.6);
const step = opt('step', 1);
const crf = opt('crf', 12);
const W = 1920;
const H = 1080;
const port = 9481;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-capture-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist',
  '--mute-audio', '--autoplay-policy=user-gesture-required', `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

let ff = null;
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
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown') console.log('[page error]', m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'evaluate failed');
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: dsf, mobile: false });
  await send('Page.navigate', { url: `http://localhost:4343/?mute&layout=16x9&pr=${pr}` });
  for (let i = 0; i < 300; i++) {
    await sleep(100);
    try { if (await evaluate('!!(window.sank && window.sank.engine && window.sank.engine.extras && window.sank.engine.extras.length)')) break; } catch {}
  }
  await evaluate('document.fonts.ready.then(() => true)');
  await evaluate(fs.readFileSync(path.join(here, 'director.js'), 'utf8'));
  const info = await evaluate('JSON.stringify(window.__promo.init())');
  const total = Math.round(await evaluate('window.__promo.DUR * window.__promo.FPS'));
  const from = opt('from', 0);
  const to = Math.min(total, opt('to', total));
  console.log('scene', info, 'frames', total, `capturing ${from}..${to} every ${step} at ${W * dsf}x${H * dsf}`);

  ff = spawn('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(60 / step), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-r', String(60 / step),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const write = (buf) => new Promise((res) => (ff.stdin.write(buf) ? res() : ff.stdin.once('drain', res)));

  const t0 = Date.now();
  for (let i = 0; i < to; i++) {
    await evaluate(`window.__promo.frame(${i})`);
    if (i < from || (i - from) % step) continue;
    // let the compositor take the frame we just drew
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: false, captureBeyondViewport: false });
    await write(Buffer.from(shot.data, 'base64'));
    if (i % 60 === 0) {
      const el = (Date.now() - t0) / 1000;
      console.log(`frame ${i}/${to}  ${(i / 60).toFixed(1)}s  ${el.toFixed(0)}s elapsed  ~${((el / Math.max(1, i - from)) * (to - i)).toFixed(0)}s left`);
    }
  }
  fs.writeFileSync(`${out}.log.json`, JSON.stringify(await evaluate('window.__promo.log'), null, 1));
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('done', out, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
  ff?.stdin.end();
} finally {
  try { chrome.kill(); } catch {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}
