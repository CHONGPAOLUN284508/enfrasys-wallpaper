# Lively Wallpaper: a live 3D aquarium for your desktop

![The wallpaper on a summer day: "Welcome World" over a tank of real water, with the glass letters W O R L D floating among fish, jellyfish and corals](docs/wallpaper/day.jpg)

A live wallpaper for [Lively Wallpaper](https://github.com/rocksdanister/lively) on Windows. Real simulated water fills the bottom of your screen, with big glass letters floating in it and more than 80 kinds of fish, sea animals and birds. The sky follows your computer's clock, and each start brings a new season. Stir the water with your mouse, throw the letters around, or grab a fish and watch it struggle.

The wallpaper is a web page. You publish your own copy for free with GitHub Pages, then paste its link into Lively. The steps are below.

It is based on [Lost at Sea](https://github.com/souranyp-stack/lost-at-sea) by souranyp-stack. See [Credits and licenses](#credits-and-licenses).

<p>
  <img src="docs/wallpaper/evening.jpg" width="49%" alt="Sunset in autumn: orange clouds over the water and the floating WORLD letters">
  <img src="docs/wallpaper/night.jpg" width="49%" alt="Night in spring: stars and the moon over the tank, an albatross flying past">
  <img src="docs/wallpaper/winter.jpg" width="49%" alt="Winter: falling snow, the water frozen over, a walrus, penguins and an arctic fox on the ice">
  <img src="docs/wallpaper/menu.jpg" width="49%" alt="The settings menu open in the top right corner, with Words, Title font, Colour, Light, Weather and Sea life">
</p>

## What it does

- **Real water.** The water is simulated, not a video. Click or drag to stir it and make waves. Grab a floating letter and throw it: it splashes down and drifts back into place.
- **Sea life.** There are 42 kinds of fish, plus dolphins, whales, turtles, rays, an octopus, squid, jellyfish, crabs, lobsters, a moray eel, corals and sea fans. Gulls, pelicans, kingfishers and other birds fly over and dive into the water.
- **They react to you.** Fish dart away from your mouse, anemones close up and crabs raise their claws. A creature you grab wriggles, bites back and breaks free.
- **Sky and light.** Morning, day, evening and night follow your computer's clock. Shadows and light rays come from the sun's side.
- **Seasons and weather.** Spring brings falling petals, summer is bright, and autumn has falling leaves. In the rainy season, drops ripple the water. In winter, snow falls, the water freezes over, and penguins, seals, a walrus, a polar bear and an arctic fox walk out onto the ice. Click the ice to crack it, or press and hold to break it.
- **Your own words.** Change the title, the lines around it and the floating letters, plus the font and colour, from the ☰ menu.

## Try it first

Open this link in your browser to see the wallpaper before you set anything up:

https://albertchong123456.github.io/Lively-wallpaper/?phone&mute&eye=HELLO&h1=Welcome%20World&sub1=Glad%20you%27re%20here.%20Give%20the%20water%20a%20stir&sub2=and%20make%20yourself%20at%20home.

You can paste the same link straight into Lively (see [step 3](#step-3-set-it-as-your-wallpaper-in-lively)). Make your own copy (step 1) if you want a link of your own that keeps working however this repository changes.

## Step 1: Copy the project into your own GitHub account

You need a free GitHub account.

1. Sign in to GitHub and open this repository.
2. Click **Fork** (top right), then **Create fork**. You now have your own copy at `github.com/YOUR-NAME/Lively-wallpaper`.
3. In your copy, open **Settings → Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**.
5. Click **Deploy the live demo** in the list on the left, then **Run workflow** → **Run workflow**.
6. Wait about 2 minutes for the run to get a green tick.

From now on, every change you commit to the `main` branch publishes the site again automatically.

## Step 2: Get your wallpaper link

1. In your copy, open **Settings → Pages**. At the top it says **Your site is live at** `https://YOUR-NAME.github.io/Lively-wallpaper/`.
2. Add the wallpaper options to the end of that address. This is your wallpaper link:

   ```
   https://YOUR-NAME.github.io/Lively-wallpaper/?phone&mute&eye=HELLO&h1=Welcome%20World&sub1=Glad%20you%27re%20here.%20Give%20the%20water%20a%20stir&sub2=and%20make%20yourself%20at%20home.
   ```

   - `phone` shows the full-screen wallpaper layout. Keep it.
   - `mute` turns off the water sounds.
   - `eye`, `h1`, `sub1` and `sub2` are the words: the small line, the title, and the two halves of the line under the title. Change them to your own, writing each space as `%20`. Without them the page shows its original "OOPS · 404 / Lost at Sea" text.
3. Open your link in a normal browser to check that it works before you move on.

The floating glass letters aren't set in the link. Change them in the wallpaper's ☰ menu under **Words → Floating word** (see [Change the look](#change-the-look)).

## Step 3: Set it as your wallpaper in Lively

1. Install **Lively Wallpaper** (free) from the Microsoft Store.
2. Open Lively and click **+** (**Add Wallpaper**).
3. Paste your link into the **Enter URL** box and click the arrow.
4. When the preview appears, click **OK**. The wallpaper is added to your library.
5. Click it in the library to set it as your wallpaper.

Three Lively settings are worth checking once:

| Setting | Where | What to choose |
| --- | --- | --- |
| Stir the water and grab creatures | Settings → Wallpaper → **Wallpaper Input** | **Mouse** (the default) |
| Keep it moving while a game or video is full screen | Settings → Performance | **Keep running** instead of **Pause** |
| Start with Windows | Settings → General | On (the default) |

To type in the ☰ menu's word boxes, set **Wallpaper Input** to **Mouse & Keyboard**. Set it back to **Mouse** when you finish, which also brings your desktop icons back.

## Two or more screens

- **A different wallpaper on each screen:** in Lively, click the screen icon at the top and choose **Per Screen**. Pick a screen, then pick a wallpaper for it. Add `&screen=1` to one link and `&screen=2` to the other so each screen remembers its own menu choices.
- **One wallpaper across all screens:** choose **Span** in the same place. Add `&titleAt=0.25` to the link so the title sits on the left screen instead of in the gap between screens.

Every live copy runs its own water simulation, so two copies use about twice the graphics power of one.

## Change the look

### The ☰ menu (top right of the wallpaper)

| Section | Choices |
| --- | --- |
| **Words** | Small line, Title, Subtitle and Floating word (up to 12 letters). Press **Apply**. **Reset** goes back to the link's words. |
| **Title font** | 3D, Bold, Script, Serif or Clean |
| **Colour** | **Sky** changes with the time of day, or pick one of 12 fixed colours |
| **Light** | Clock (follows your computer), Morning, Day, Evening or Night |
| **Weather** | Random (a new season each start), Spring, Summer, Autumn, Winter or Rainy |
| **Sea life** | Few, Normal or Lots; Birds on or off; New fish |
| **Play** | Waves, Bubbles, Toss, Shake, Sound and Reset |
| **Winter Edition** | Winter on or off, Thaw, and a Freeze slider |

Your choices are saved and come back after a restart. With `screen=1` and `screen=2` in the links, each screen keeps its own.

### Link options

Add these to the end of your link, each starting with `&`:

| Option | Example | What it does |
| --- | --- | --- |
| `eye` | `eye=HELLO` | The small line above the title (`eye=` hides it) |
| `h1` | `h1=Welcome%20World` | The title |
| `sub1`, `sub2` | `sub1=Glad%20you%27re%20here.` | The two halves of the line under the title |
| `time` | `time=night` | Fix the time of day: `morning`, `day`, `evening` or `night` |
| `season` | `season=winter` | Fix the season: `spring`, `summer`, `autumn`, `winter` or `rainy` |
| `screen` | `screen=2` | Separate saved menu choices for each screen |
| `bottom` | `bottom=48` | Keep the sand above a taskbar this many pixels tall |
| `titleAt` | `titleAt=0.25` | Move the title left or right (0 is the left edge, 1 the right) |
| `pr` | `pr=1` | Draw at a lower resolution, which runs smoother on a slow laptop |

## Keep your copy up to date

When this repository gets new features, open your copy on GitHub and click **Sync fork** → **Update branch**. Your site is published again in about 2 minutes. Lively shows the new version the next time it loads the wallpaper. To reload it now, right-click Lively's icon next to the clock, choose **Exit**, then open Lively again.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| The link shows **404 Not Found** | The site isn't published yet. Check that **Settings → Pages → Source** is **GitHub Actions** and that the run in the **Actions** tab has a green tick. If not, run **Deploy the live demo** again. |
| The title says **Lost at Sea** | Your link has no words in it. Add `eye`, `h1`, `sub1` and `sub2` (see [step 2](#step-2-get-your-wallpaper-link)), or type your words in the ☰ menu. |
| The wallpaper freezes when a window is full screen | In Lively, set **Settings → Performance** to **Keep running**. |
| The mouse doesn't stir the water | In Lively, set **Wallpaper Input** to **Mouse**. |
| Right-click or desktop icons stopped working | In Lively, switch **Wallpaper Input** to **Mouse & Keyboard** and back to **Mouse**. |
| The taskbar covers the sand | Add `&bottom=48` to the link (use your taskbar's height). |
| It feels slow or the fan gets loud | Add `&pr=1` to the link, and set **Sea life** to **Few** in the ☰ menu. |

## For developers

Run it on your own computer with `npm install` and then `npm run dev`, and open http://localhost:4343/?phone. It is built with React, TypeScript, Vite, three.js (WebGL2) and Rapier 2D. The creatures, sky, corals and 3D title are rendered in Blender by the scripts in `tools/blender`.

## Credits and licenses

This wallpaper is built on other people's work. Please keep these credits if you share or change it.

### The original project

- **[Lost at Sea](https://github.com/souranyp-stack/lost-at-sea) by souranyp-stack** made the water simulation, the physics, the original aquarium, the Winter Edition and the original pictures. This repository is a GitHub fork of it. As its [PROMPTS.md](PROMPTS.md) explains, its pictures were made with ChatGPT and its code with Claude Code.
- The look of Lost at Sea was inspired by a design by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)) on X.
- **Lost at Sea has no license file.** Its author keeps the copyright to the original code and pictures. GitHub's terms let you view and fork it on GitHub. For any other use, such as selling it or hosting it somewhere other than GitHub, ask the author first.

### Added in this fork

The Blender-rendered creatures, skies and 3D title, the seasons and weather, the creature behaviour, the settings menu and the Lively setup were made with Claude Code (Anthropic).

### Libraries

Installed by npm. Each one's license file comes with it.

| Library | Used for | License |
| --- | --- | --- |
| [three.js](https://threejs.org) | 3D drawing | MIT |
| [Rapier](https://rapier.rs) (`@dimforge/rapier2d-compat`) | Physics of the floating letters | Apache-2.0 |
| [React](https://react.dev) | The page and the menu | MIT |
| [opentype.js](https://github.com/opentypejs/opentype.js) | Reading fonts to build the 3D letters | MIT |
| [GSAP](https://gsap.com) | Animation in the original demo page | GSAP Standard License (free) |
| [Vite](https://vite.dev) and [TypeScript](https://www.typescriptlang.org) | Building the site | MIT and Apache-2.0 |

### Fonts

All under the SIL Open Font License 1.1:

- **Inter** and **Instrument Serif**, through [Fontsource](https://fontsource.org)
- **Montserrat** by the Montserrat Project Authors and **Great Vibes** by the Great Vibes Pro Project Authors. Their license files are in `src/assets/fonts`.

### Tools

- The creatures, skies, corals and 3D title were rendered with [Blender](https://www.blender.org).
- It runs as a wallpaper in [Lively Wallpaper](https://github.com/rocksdanister/lively) by rocksdanister. Lively is a separate app and is not part of this repository.
