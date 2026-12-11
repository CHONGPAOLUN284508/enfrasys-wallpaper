/*
 * Saves the seabed's painted decorations (corals, sea fans, starfish, shells,
 * snails, seahorses) as PNGs, for reef.py to turn into lit 3D renders. Needs
 * the page running (npm run dev) and Playwright. ?painted keeps the page from
 * laying the renders over the drawings.
 *
 *   node tools/blender/export_reef.cjs http://localhost:4343/ /tmp/reef
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const url = process.argv[2] || 'http://localhost:4343/';
  const out = process.argv[3] || '/tmp/reef';
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // a 2x screen, so the drawings are painted large
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  await p.goto(url + '?phone&mute&painted&season=summer&time=day');
  await p.waitForFunction(() => window.sank && window.sank.engine && window.sank.engine.reef, null, { timeout: 120000 });
  const items = await p.evaluate(() => {
    const seen = new Set();
    const hex = (c) => c.split(',').map((v) => (+v).toString(16).padStart(2, '0')).join('');
    return window.sank.engine.reef.things
      .filter((t) => ['coral', 'fan', 'star', 'shell', 'snail', 'seahorse'].includes(t.kind))
      .map((t) => ({ id: `${t.kind}-${hex(t.color)}`, kind: t.kind, w: t.canvas.width, h: t.canvas.height, png: t.canvas.toDataURL('image/png') }))
      .filter((t) => !seen.has(t.id) && seen.add(t.id));
  });
  for (const s of items) {
    fs.writeFileSync(path.join(out, s.id + '.png'), Buffer.from(s.png.split(',')[1], 'base64'));
    delete s.png;
  }
  fs.writeFileSync(path.join(out, 'reef.json'), JSON.stringify(items, null, 1));
  console.log('saved', items.length, 'drawings to', out);
  await b.close();
})();
