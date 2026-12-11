/*
 * Saves every fish skin the page paints (the 2D drawings) as PNGs, for fish.py to
 * turn into lit 3D renders. Needs the page running (npm run dev) and Playwright.
 *
 *   node tools/blender/export_skins.cjs http://localhost:4343/ /tmp/skins
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const url = process.argv[2] || 'http://localhost:4343/';
  const out = process.argv[3] || '/tmp/skins';
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(url + '?phone&mute&season=summer&time=day');
  await p.waitForFunction(() => window.sank && window.sank.engine && window.sank.engine.eco, null, { timeout: 120000 });
  const skins = await p.evaluate(() => {
    const eco = window.sank.engine.eco;
    const ids = ['ember', 'tetra', 'tang', 'angel', 'gold', ...eco.catalog.keys()];
    return ids.map((id) => {
      // the painted skin, before any baked picture is laid over it
      const cat = eco.catalog.get(id);
      const sk = cat ? cat.skin() : eco.skinFor(id).skin;
      return { id, png: sk.canvas.toDataURL('image/png'), len: sk.len, ht: sk.ht, w: sk.canvas.width, h: sk.canvas.height };
    });
  });
  for (const s of skins) {
    fs.writeFileSync(path.join(out, s.id + '.png'), Buffer.from(s.png.split(',')[1], 'base64'));
    delete s.png;
  }
  fs.writeFileSync(path.join(out, 'skins.json'), JSON.stringify(skins, null, 1));
  console.log('saved', skins.length, 'skins to', out);
  await b.close();
})();
