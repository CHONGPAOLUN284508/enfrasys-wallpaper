# Lost at Sea

A 404 page that sank. TideLab lost a page, and it ended up underwater: a tank of real, simulated water with the 404 floating in it, inside a browser window on a Mac desktop. Drag or shake the window and the water sloshes, splashes over the headline and throws the digits around. Fish a digit out and toss it back in. Switch on the **Winter Edition** and the water freezes solid until you shake the ice to pieces. On a phone the page fills the screen, and the phone itself is the window: shake it.

## ▶ Play it live

| | 🖥️ Desktop | 📱 Mobile |
| --- | --- | --- |
| 🌊 **Lost at Sea** | [Open on a computer](https://souranyp-stack.github.io/lost-at-sea/) | [Open on your phone](https://souranyp-stack.github.io/lost-at-sea/) · [phone version on a computer](https://souranyp-stack.github.io/lost-at-sea/?phone) |
| ❄️ **Winter Edition** | [Open on a computer](https://souranyp-stack.github.io/lost-at-sea/?winter) | [Open on your phone](https://souranyp-stack.github.io/lost-at-sea/?winter) · [phone version on a computer](https://souranyp-stack.github.io/lost-at-sea/?phone&winter) |

One link works everywhere: a computer gets the Mac desktop with the window you drag and shake, and a phone gets the page full screen, where you shake the phone itself. On a computer? Scan the code to open it on your phone. The original AQUA flood demo is at [aqua.html](https://souranyp-stack.github.io/lost-at-sea/aqua.html).

<img src="docs/qr-phone.png" width="140" alt="QR code that opens the live demo on a phone">

![Lost at Sea on a desktop](docs/desktop.jpg)

<p>
  <img src="docs/winter.jpg" width="75%" alt="The Winter Edition: the water frozen solid under falling snow">
  <img src="docs/phone.jpg" width="19.5%" alt="Lost at Sea on a phone, full screen, frozen">
</p>

It is a React + TypeScript + Vite app using three.js (WebGL2), Rapier 2D and GSAP. Every visual is rendered live, with no video and no prerecorded animation, and the sound is synthesized. To run it: `npm install`, `npm run dev`, then open http://localhost:4343 (more under [Run](#run)).

## Try it

- **On a computer:** open the [live demo](https://souranyp-stack.github.io/lost-at-sea/) and drag the browser window by its toolbar, then shake it. Grab a digit, lift it out and throw it back in. The **Winter** button in the AQUA CONTROLS panel on the left freezes the water; shake the window to break the ice.
- **On a phone:** open the same link. The page fills the screen. Stir the water with a finger, flick the digits, and open the menu (top right) for the controls and the Winter Edition. On an iPhone, tap the page once and choose **Allow** when it asks for motion access, then shake the phone to slosh the water and break the ice. Without motion, **Shake** in the menu or fast taps on the ice work too.
- **The phone layout on a computer:** add `?phone` to the link, or open Chrome's device mode (⌥⌘I, then ⇧⌘M), pick a phone and reload. The layout is chosen when the page loads.
- **Sound** starts at your first click or tap; the round button turns it off. Add `?mute` for none at all.

Every push to `main` builds the site and publishes the live demo on GitHub Pages (`.github/workflows/pages.yml`). The page needs WebGL2; a recent Chrome, Safari, Edge or Firefox has it.

## Lost at Sea (the main page)

http://localhost:4343 opens a "TideLab" 404 page that is already underwater. The browser window floats over the dusk lake photo with its reflection in the water. Its page shows the nav, the "Lost at Sea" headline, and a round sound button. Below that is a tank of real water:

- **The digits:** three frosted-glass digits, 4 0 4, extruded from Inter Bold's outlines. They are weighted at the base, so they float upright and right themselves: one 4 rides the surface, the 0 rests tilted on the sand, and the other 4 sits half under.
- **The tank:** fish, two crabs, plants that bend with the water, rocks and fine sand, with caustics, god rays and rising bubbles.
- **The surface:** a glossy band of the water's top recedes toward the back glass. Small idle waves keep it alive. Their periods are computed from the tank's own sloshing period and kept clear of it, so they never build up into a runaway slosh.

What you can do:
- **Drag the window** by its tab strip or toolbar, or shake it: the water follows the real motion and splashes up over the headline. ⌥-drag tilts it.
- **Fish a digit out** and toss it back in. When you leave them alone, a slow current carries the digits back to their places.
- Close and minimize have nowhere to go, so the window shakes its head (and the water with it). Zoom maximizes.
- **Sound** is a soft, synthesized water bed: lapping against the glass, a low underwater hush, a slosh that follows the motion, gentle splashes and bubbles. It starts at your first click or key press. The sound button turns it off, and `?mute` keeps it from starting at all.

The code is in `src/sank/`. It reuses the engine below with its own scene: `SankEngine.ts`, plus `SoftWater.ts` for the sound and `page.ts` for the back wall the water splashes over. The original AQUA flood demo is still at http://localhost:4343/aqua.html.

### Winter Edition

The aquarium stays the default; winter is something you switch on, with **Winter** in the control panel's Winter Edition section, `?winter` in the URL, or `window.sank.winter.start()`.

- **The desktop turns to winter.** The wallpaper crossfades to the same lake and mountains under snow (`src/assets/wallpaper-winter.jpg`), and the window's reflection in the lake fades, because the window now stands over snow. Snow falls in depth: far flakes pass behind the window, near ones and a few big out-of-focus flakes drift in front of it, and gusts of wind push them. Snow settles on the window's top edge and on the Dock, icicles grow under the window, and fern-like frost grows in from the window's edges, longest in the corners.
- **The water freezes.** It stills first, then a freeze front moves through it over about 16 seconds: a skin forms on the surface, the sheet thickens downward, and it grows faster in from the cold glass. Crystals feather out ahead of the front. The ice is clear and cold blue, milky where it froze fast against the glass, with tiny trapped bubbles, faint crystal boundaries and twinkling rime on top. The digits, the "Take me home" button and the sunken card are held inside it, rimed with frost, and the fish and plants slow to a stop.
- **Shake the window to break it.** Dragging or shaking the window (or Shake window in the panel) strains the ice. It cracks from the glass, from the trapped pieces and down from the surface, and at each step of strain the ice breaks out round one trapped piece, top first. The piece pops free, and you can grab and throw it again. A free piece still inside the ice breaks its way through. After the last piece, the whole sheet shatters into floating chunks of ice that melt away. Clicking the ice knocks a star of cracks into it, and a piece thrown onto the ice cracks it instead of splashing. About 24 seconds after the sheet shatters, the water freezes over again.
- **Thaw** (or Winter again) melts the ice, stops the snow and turns the desktop back into the original aquarium. **Freeze** sets how far the water is frozen, from 0 to 100%.
- **Sound:** the water's own sounds die away as it freezes, a cold wind blows, and the ice ticks as it forms, cracks with a glassy snap and crashes when it shatters.

| Query | What it does |
| --- | --- |
| `?winter` | Starts the Winter Edition at load; the water freezes over |
| `?winter=frozen` | Starts it frozen solid, on calm water |

`window.sank.winter` scripts it (everything runs on the engine's clock, so `manualClock()` and `advance()` capture it exactly):

| Call | What it does |
| --- | --- |
| `start({ frozen? })` | Turns the desktop to winter and freezes the water (at once with `frozen`). Resolves when the winter wallpaper is decoded |
| `setFreeze(p, { instant? })` | Moves the freeze front to `p` (0..1) |
| `thaw({ instant? })` | Melts the ice and brings the aquarium back |
| `crack(x, y, strength?)` | Knocks on the ice at content px (y up from the bottom) |
| `shakeWindow()` | The panel's Shake window |
| `freeze`, `phase`, `stress`, `active`, `state()` | Where it is: `phase` is off, freezing, frozen, breaking, broken or thawing |
| `ready()` | Resolves when the winter wallpaper is decoded |

`engine.reset()` in winter clears the ice and lets the water freeze again; to capture a frozen still, call `reset()` and then `start({ frozen: true })`. The code is in `src/sank/winter/`: `Winter.ts` runs it, with `Snowfall.ts`, `Frost.ts`, `Cracks.ts`, `IceChips.ts` and `Floes.ts`. The freeze front itself is in `src/engine/render/iceField.ts`, shared by the physics (which water and pieces are held) and the composite shader (what is drawn as ice).

### On a phone or tablet

Lost at Sea runs on phones and tablets too, in both orientations, Winter Edition included. A tablet keeps the desktop layout and takes the same finger gestures; its control panel starts as a pill in the bottom-left corner, and a tap opens it. A finger drags the window by its toolbar (it moves after a few pixels, so a tap stays a tap), a double tap on the toolbar zooms it, with Tilt mode on a drag turns it, and shaking the window by its toolbar breaks the ice; the water, the pieces and the ice take the same gestures as on a phone (below).

A phone gets the page itself, full screen, the way a phone site looks: no Mac desktop around it (no menu bar, window toolbar, Dock, wallpaper or control panel) and nothing along the bottom. The page fills the screen edge to edge, upright and on its side, and the tank spans its whole width. The tank, digits, fish and plants are sized for the phone; only the tank's shape changes when you turn it, and a frozen tank refreezes at its new shape instead of stretching.

- **Header:** only a menu button in the top-right corner. It opens a menu over the dimmed page and turns into an X; the X, a tap anywhere outside the menu or Escape closes it (that tap only closes the menu: the water under it does not take it).
- **Menu:** the page's links and Get Started, then the controls the desktop keeps in its panel: Play (Waves, Bubbles, Toss, Shake, Sound, Reset) and the Winter Edition (Winter on/off, Thaw and the Freeze slider). On its side the controls sit beside the links. The page's own mute button stays in its bottom-right corner.
- **Hero:** the words are sized to the screen (the headline as wide as it allows) and set in the room between the bar and the water, with the winter hint between the words and the pieces' heads.
- **The real phone's edges:** the page asks for `viewport-fit=cover` and keeps the bar, the menu and the mute button inside `env(safe-area-inset-*)`, so the button sits under a notch and above the home bar; the page draws no status bar of its own.

On a phone there is no window to shake, so the phone is the window: its own motion (`devicemotion`) pushes the water and strains the ice through the same path a window drag takes on a desktop, at the phone's real acceleration (1 m/s² is 1/9.81 of the tank's gravity). iOS asks before a page may feel motion; the page asks on the first tap on the page, or from the menu's Shake. Gestures:

- **Stir the water** by moving a finger through it; a tap lets bubbles go.
- **Grab and throw:** touch a digit (or the button, or the card), lift it and flick it. One finger at a time does things; a second finger is ignored.
- **Break the ice:** shake the phone until the pieces break free one by one and the sheet shatters (a firm shake of about two seconds). Without motion (refused or missing), fast taps on the ice break it too: each tap knocks a star of cracks, taps in quick succession hit harder, and 15 to 20 shatter it. Tap a trapped piece to crack the ice around it. **Shake** in the menu plays a shake of the phone for you.

`window.sank.menu` has `open()`, `close()`, `toggle()`, `isOpen` and `progress` (0 to 1); the button is `.lv-burger`, and the menu's controls are `[data-ctl=wave|bubbles|toss|shake|sound|reset|winter|thaw|freeze]` (the slider is `input[data-ctl=freeze]`, 0 to 100). `window.sank.motion` (null on a desktop) has `shake(seconds, strength)` (a shake on the engine's clock, strength in m/s²), `feel(x, y)` (one reading in the phone's axes, m/s²), `request()` and `state` (`ask`, `asking`, `on`, `denied` or `unavailable`). The page listens to any `devicemotion` event, so a capture can dispatch its own: see the shake recipe under Run. The menu's motion and a shake run on the engine's clock, so `manualClock()` and `advance()` capture them frame by frame.

Phone mode is chosen once at load, from the screen size (the shorter side under 600 px): `?phone` forces it on a desktop browser and `?phone=0` turns it off. The fixed `?layout=` screens never use it, so recordings and the desktop look exactly as before. The touch behaviours (taps that knock the ice, the panel in the corner) follow the main pointer: a coarse one is a touch screen, and a mouse sees no change. To keep phones smooth, the water solves with fewer pressure sweeps; touch input runs on the engine's clock, so `manualClock()` and `advance()` capture finger gestures frame by frame like the mouse.

## Run

```bash
npm install
npm run dev
```

Then open http://localhost:4343 (the sunken 404) or http://localhost:4343/aqua.html (the AQUA flood).

| Query | What it does |
| --- | --- |
| `?mute` | No sound at all: no AudioContext is ever created |
| `?layout=16x9` / `9x16` / `1x1` | A fixed 1920×1080, 1080×1920 or 1080×1080 screen, scaled to fit, for recording |
| `?demo` | AQUA page only: plays the 20-second film in a loop, with the controls hidden |
| `?q=high` / `med` / `low` | Simulation resolution (default `high`) |
| `?pr=1.5` / `?msaa=0` | Override the render pixel ratio or the multisampling of the 3D pieces. On Lost at Sea an explicit `?pr` also sets the 2D canvases' resolution (the page behind the water, the button and card prints, frost, snow, cracks, the lake reflection), past their usual 2× cap, for close-up captures |

For a clean social recording, open `?layout=16x9&demo` (or `9x16`, `1x1`) full screen and capture the browser.

## The AQUA flood (aqua.html)

The demo Lost at Sea grew out of: an ordinary desktop whose browser window turns into a glass aquarium. Click **Break the rules.** and a wave rolls into the window, the page breaks into real 3D pieces, and the tank fills. From then on the water answers the window: drag it and the water lags behind, stop and it slams into the glass, shake it and it throws spray, tilt it and the water stays level with the world. The wallpaper is the dusk lake picture in `src/assets/wallpaper.jpg`, and the gallery prints on its site are crops of it.

What you can do:

- **Break the rules.** starts the flood: a low rumble, the page trembles, droplets bead on the bottom edge, then the wave enters from the right, crashes into the far wall, rebounds and settles at about 60%.
- **Drag the window** by its tab strip or toolbar. The water feels the window's real acceleration: a quick move sloshes it, a sudden stop slams it into the glass, repeated shaking builds big waves, and a violent shake throws foam and droplets. The window never rotates during an ordinary drag.
- **Tilt:** hold ⌥ while dragging the title bar (or turn on Tilt mode) to rotate the tank. The water stays level with the world, and the window eases back when you let go.
- **Grab any piece** (a letter, a card, an icon, the button), lift it out, swing it and throw it back; it splashes in proportion to its size and speed. Pieces pushed under come back up. Moving the cursor through the water stirs it.
- **Trash:** drag a floating app icon onto the Trash in the dock. The can fills with water and bubbles.
- **Fish** dart away when you click near them. When the water is calm, the orange fish comes to say hello to the cursor.
- **Music:** press play on the music card (before or after the flood). The water pulses to the beat, even with the sound off.
- **Drain:** click the grate in the sand (or Drain). A vortex pulls the water down, the pieces settle as it drops, and then time runs backwards: every letter, card and icon flies home along an arc, squares up and turns back into the live page. Nothing is faked at the end; the DOM takes over again.
- The **traffic lights** work: close and minimize send the window to the dock (click the Wave icon to bring it back), and zoom maximizes it. Resizing the window moves the tank's walls, and the water follows.

The control panel on the left has Tsunami (Send a wave once flooded), Shake window, Tilt mode, Drain, Add object, Sound, Water level, Gravity, Reset, Replay demo and Fullscreen.

## How it's made

| Module | File |
| --- | --- |
| Window manager, motion tracking | `src/engine/WindowManager.ts` |
| Fluid simulation | `src/engine/fluid/FlipFluid.ts` |
| Rigid bodies, fluid coupling | `src/engine/physics/Bodies.ts` |
| 3D pieces (geometry) | `src/engine/render/geometry.ts` |
| Materials | `src/engine/render/solidShader.ts` |
| Water rendering | `src/engine/render/AquaRenderer.ts`, `shaders.ts` |
| Reading the page | `src/engine/pieces.ts` |
| Ecosystem | `src/engine/eco/` |
| Bubbles, spray, motes | `src/engine/fx/Effects.ts` |
| Sound | `src/engine/audio/AudioEngine.ts` |
| Demo choreography | `src/engine/Demo.ts` |
| State machine, loop, restore | `src/engine/Engine.ts` |

- **Water** is a 2D FLIP/PIC simulation on a MAC grid (about 10,000 particles at 16:9). It uses particle separation with a cache-friendly half stencil, and drift compensation scaled to pixel units so the volume stays constant. A fixed 60 Hz step takes up to three substeps when the water moves fast, and a light bulk damping lets a tsunami calm down within seconds. Particle-based water was chosen over a height field because it can overturn, break and throw droplets. It runs on the CPU, so the same arrays feed the rigid-body coupling directly.
- **Window motion** is sampled every frame from the content's real position. Velocity and acceleration are smoothed so pointer jitter doesn't read as huge forces, and soft-limited so a wild flick stays stable. The acceleration enters the simulation as an inertial force, opposite to the container's acceleration, added to gravity in the window's rotated frame. The same effective gravity drives the pieces.
- **Pieces** are read from the live DOM (`data-phys` attributes) and become real 3D solids:
  - **Type** is extruded from the page's own font files: the same WOFF outlines Chrome draws, parsed with opentype.js and placed at each character's measured position.
  - **Cards, the button, chips and icons** are bevelled slabs. Their front face carries a pixel-exact print of the element, rasterized through an SVG foreignObject with the site's stylesheet and embedded fonts.
  - **The knob and the crystal sculpture** are true 3D meshes. The images on the page are rendered from those same meshes.

  At the swap the solids start flat, exactly matching the page, and gain their thickness as they break loose.
- **Materials** come from one shader with these presets:
  - clear glass, frosted porcelain type, ivory lacquer, brushed aluminium, glossy icon plastic, photo acrylic and optical crystal
  - screen-space refraction of everything behind, with chromatic dispersion and Beer–Lambert absorption (long paths at the edges read greener)
  - Fresnel reflections of a studio environment, and a light sweep when a piece lands home

  The pieces sit in four depth layers (photos, cards, type, everything else) that pass in front of one another, rendered with a perspective camera aligned so the page plane maps 1:1 onto pixels.
- **Coupling:** pieces are solid obstacles for the water, which flows around them and is pushed by them. Particles pushed out of a piece always leave through a face that opens into the tank, so water is never trapped. Pieces get buoyancy from the local water level (a per-column field that ignores floating pieces and spray) at sample points, so they right themselves. Drag toward the surrounding water's velocity is integrated exactly, so it can't pump energy in. Densities differ by material: icons float high, glass cards float partly submerged, the photos, two cards, the knob and the crystal sink.
- **Rendering:**
  - The particles are splatted into a density field and blurred for smooth normals.
  - The composite shades the water: refraction and magnification of what's behind, depth-based absorption with sunlit in-scattering, animated caustics, god rays that sway with the surface, the mirror under the surface, a bright meniscus, lens-like droplets with dark rims and highlights, and whitewater on crests and impacts.
  - The glass walls get thin highlights.
  - Bubbles and suspended motes are drawn on top.
- **Ecosystem:**
  - a pebbled sand bed with a drain grate, and procedurally shaded rocks
  - plants as Verlet chains that bend in the same velocity field
  - painted fish: an orange fantail, a school of tetras, tangs, angelfish and goldfish. Their tails beat toward and away from the glass, so in side view they foreshorten. They school, avoid the floating pieces and the glass, flee clicks and shakes, and are carried by strong currents.
  - a crab that patrols the sand
- **Sound** is all synthesized: rumble, crashes against the glass, slosh that follows the water's energy, splashes sized by impact, bubbles, an underwater room tone, a drain gurgle, restore chimes and a soft procedural track. Nothing plays until the first click or key press, and `?mute` keeps the audio engine from starting at all.
- **Performance:**
  - Physics state lives outside React.
  - The pressure solve runs over a gathered list of water cells, and uses fewer iterations per substep.
  - The canvas and render targets are allocated once at the largest size the window can reach, so resizing never reallocates. The canvas stays composited under the opaque page, and the swap only makes the page transparent.
  - One hidden warm-up frame at load compiles every shader and uploads every piece's geometry and texture, so the click doesn't stall.
  - The whole 20-second demo averages 60 fps at 1920×1080 on an Apple-silicon Mac at 2× pixel density, with a worst frame of 45 ms at the click.
  - If frames still run long, the solver steps down in quality on its own.

## Stills for checking

From this folder, `tools/shot.mjs` drives headless Chrome (GPU, `--mute-audio`) on a manual clock and saves full-resolution PNGs. That makes the simulation, GSAP and the window's motion advance frame by frame, so a scripted moment always lands on the same frame:

```bash
node tools/shot.mjs steps.json out/ "layout=16x9" 1920x1080
```

`window.aqua.engine` exposes these for scripting:
- `manualClock()` and `advance(seconds)`
- `tsunami()`, `drainAndRestore()`, `wave()`, `addObject()`
- `pointerDown` / `pointerMove` / `pointerUp`

`window.aqua.audioSelfTest()` renders the sound engine offline, without playing anything, and reports its levels.

`AQUA_PORT=4363 node tools/shot.mjs …` points the tool at a dev server on another port. `tools/winter-test.json` runs the Winter Edition through a whole cycle (freeze, maximize, knock, shake until it shatters, the Freeze slider, Reset, thaw, the panel toggle) with checks that throw on failure, and saves stills along the way:

```bash
node tools/shot.mjs tools/winter-test.json out/ "layout=16x9" 1920x1080
```

On an emulated phone: `MOBILE=1` turns on a mobile viewport, touch emulation and a phone user agent, `DSF=3` sets the device scale, and `THROTTLE=4` slows the CPU 4×. Steps can then drive fingers through CDP `Input.dispatchTouchEvent`: `{ "touch": [[x, y], …] }` (down, a move per later point, up), `{ "tap": [x, y] }`, `{ "pinch": [[[x1, y1], [x2, y2]], …] }`, and `{ "viewport": "WxH" }` to turn the phone. With `"advance": true` the engine steps one frame after each touch event; points can also be a JS expression that returns them. `{ "cdp": ["Domain.method", {…}] }` sends any DevTools command, such as `Emulation.setSafeAreaInsetsOverride` for a notch. `tools/phone-test.json` checks the full-screen page (no desktop, nothing along the bottom, the edges), the menu and its controls by real taps, stir, bubbles, throw and two fingers, knocking the ice, a shake of the phone through `devicemotion`, fast taps that break the ice without motion, Shake, Thaw and the Freeze slider in the menu, turning the phone, and the safe areas, with checks that throw on failure; `tools/tablet-test.json` does the same for a tablet:

```bash
MOBILE=1 DSF=3 node tools/shot.mjs tools/phone-test.json out/ "" 390x844
```

```bash
MOBILE=1 DSF=2 node tools/shot.mjs tools/tablet-test.json out/ "" 1024x768
```

A shake of the phone, for a capture on the manual clock: each frame, dispatch one reading and step the engine. The page reads `acceleration` (m/s², the phone's axes: x to the right of the screen held upright, y up toward its top) and does not check `isTrusted`:

```js
const A = 25, hz = 3; // m/s² at the peak, shakes a second; 25 at 3 Hz shatters the ice in about 2.3 s
for (let i = 0; i < 150; i++) {
  const x = A * Math.sin(2 * Math.PI * hz * (i / 60));
  window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x, y: 0, z: 0 }, accelerationIncludingGravity: { x, y: -9.81, z: 0 }, rotationRate: { alpha: 0, beta: 0, gamma: 0 }, interval: 16 }));
  sank.engine.advance(1 / 60);
}
```

On its side (`screen.orientation.angle` 90) shake along `y` to move the water sideways. CDP's `Emulation.setSensorOverrideEnabled` and `setSensorOverrideReadings` (`linear-acceleration`, with `accelerometer` and `gyroscope`) reach `devicemotion` too when they are set before the page loads, but their events arrive on Chrome's own 16 ms timer rather than per frame.

`SEED=7` makes a run repeatable so two builds can be compared pixel for pixel: `Math.random` is seeded, the on-screen clock reads 9:41 and `requestAnimationFrame` never fires, so nothing moves until a step calls `manualClock(true)` and `advance()`.

## Credits

The look of the page was inspired by a design by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)) on X. The fonts are Inter and Instrument Serif (SIL Open Font License), through Fontsource.
