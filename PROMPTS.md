# The prompts

How Lost at Sea was made, prompt by prompt, as shown in the YouTube tutorial. The pictures came from ChatGPT, the code
from Claude Code. Copy them, change them, and make your own.

Play the result live: [desktop](https://souranyp-stack.github.io/lost-at-sea/) · [mobile](https://souranyp-stack.github.io/lost-at-sea/) (the same link, open it on your phone and shake it) ·
[Winter Edition](https://souranyp-stack.github.io/lost-at-sea/?winter) · [phone version on a computer](https://souranyp-stack.github.io/lost-at-sea/?phone).

## 1. The first idea (ChatGPT, text only)

My first try, typed straight into ChatGPT with no reference, exactly as I sent it:

```text
Can you create a desktop hero with water and element shaking (like there a tsunami come and fill the hero desktop with ui element and when the laptop is shaking the water tank move, I want to create this demo inside claude
```

## 2. Start from a reference, then make it your own

The better start: I gave ChatGPT a screenshot of the design that inspired me (Damir Sokolovsky's 404 post on X,
@heydamir) and asked it to make the image different. Then I made it my own: its own name (TideLab), navigation and
headline. A reference gets you much closer to what you have in mind than words alone.

## 3. The background on its own

For the desktop wallpaper behind the browser window, I asked ChatGPT for the landscape without the window:

```text
Can I have only the background landscape this time? Remove the entire window visual and keep only the background.
```

## 4. One detailed prompt for Claude Code

I asked ChatGPT to turn the concept into one detailed prompt. This is exactly what Claude Code received, with the
concept image attached. It built the first version (the AQUA flood, `aqua.html`) from it, and the 404 page that sank
came out of the iterations after.

```text
AQUA OS — The Liquid Desktop
Act as an award-winning creative developer, senior UI/UX designer, WebGL shader specialist and real-time physics engineer.
Build a fully functional, highly realistic, interactive desktop experience where an ordinary operating system transforms into a living aquarium.
The goal is to create an unexpected and visually impressive experience suitable for a viral social media demonstration on X, Instagram, TikTok and LinkedIn.
This must be a real interactive experience, not a video, static mockup or prerecorded animation.
Use the attached reference images as visual inspiration, but create an original experience with significantly more interaction and realistic physics.
1. Realistic desktop environment
Create a realistic macOS-inspired desktop environment viewed directly from the front, as if the user is looking at an actual computer screen.
Do not create a physical laptop, keyboard, desk or perspective mockup.
The desktop should include:

* Cinematic mountain and lake wallpaper at dusk.
* Authentic-looking top system menu bar.
* Wi-Fi, battery, search and time indicators.
* Translucent application dock with recognizable, high-quality icons.
* Desktop folders and shortcuts.
* A draggable browser window.
* Realistic browser tabs, address bar and navigation controls.
* macOS-style red, yellow and green window buttons.
* Natural window shadows and rounded corners.
* Working minimize, maximize and restore interactions.

The browser window should occupy approximately 80% of the desktop, leaving enough space around it to demonstrate dragging and shaking.
Keep the external desktop wallpaper stationary when the browser window moves.
2. Hero interface inside the browser
Create a premium creative technology website named AQUA.
Visual direction:

* Dark charcoal background.
* Deep ocean blue and subtle teal accents.
* Elegant ivory typography.
* Sophisticated glassmorphism.
* Minimalist editorial layout.
* Refined spacing and balanced composition.
* No excessive gradients, neon glow or generic AI-generated UI.

Main headline:
“Design in Motion.”
Supporting text:
“An interface that refuses to stay still.”
Include a minimal navigation, a performance chart, weather widget, music player, image gallery, glass sculpture and a few floating design components.
Initially, everything must be perfectly aligned and organized.
Add a prominent but elegant button labeled:
“Break the rules.”
Add a small secondary instruction:
“Some interfaces are meant to be shaken.”
3. The unexpected tsunami
When the user clicks “Break the rules,” trigger a cinematic sequence.
0–0.5 seconds:
Introduce subtle vibrations and a low-frequency rumbling sound.
0.5–1.5 seconds:
The interface begins trembling. Small droplets appear near the bottom edge.
1.5–3 seconds:
A massive translucent ocean wave enters from the right side of the browser viewport.
The wave crashes against the opposite wall and rebounds naturally.
3–5 seconds:
The wave breaks the original UI layout apart. Cards, icons, buttons and individual headline letters detach and become physical objects.
5–7 seconds:
The water settles at approximately 55–65% of the browser viewport height.
The browser transforms into a sealed glass aquarium.
All water must remain inside the browser content area. Never allow water to spill across the desktop wallpaper, title bar or outside the window.
4. Real-time liquid physics
The water is the most important visual element of this experience.
Create a real-time fluid simulation with:

* Natural water inertia.
* Surface tension.
* Wave propagation.
* Momentum transfer.
* Turbulence.
* Wall collisions.
* Wave reflection.
* Dynamic splashes.
* Suspended droplets.
* Foam along breaking waves.
* Underwater bubbles.
* Gradual energy dissipation.

Water must have a continuous, organic surface.
Strong movements should generate steep waves, breaking crests and detached droplets.
When the user stops interacting, waves should continue oscillating before gradually returning to equilibrium.
Do not create a simple sine-wave animation, flat SVG wave, blue rectangular overlay or looping ocean video.
5. Draggable browser window — core interaction
Make the entire browser window draggable by its title bar.
The user must be able to freely move the browser around the virtual desktop.
The water simulation must respond to the actual velocity and acceleration of the window.
Important physical behavior:

* When the window accelerates to the right, the water initially moves toward the left.
* When the window accelerates upward, the water is pushed downward relative to the container.
* When the user suddenly stops, the water continues moving because of inertia.
* When the direction changes rapidly, water crashes against the opposite wall.
* Repeated horizontal shaking creates large oscillating waves.
* Aggressive shaking creates turbulence, foam and airborne droplets.
* Gentle movements create subtle ripples.

Track the window position over time and calculate its velocity and acceleration.
Apply an inertial force opposite to the container acceleration to the fluid and submerged rigid bodies.
Smooth noisy pointer acceleration and clamp extreme forces to maintain numerical stability.
Do not directly link the water surface angle to the cursor position.
The liquid must react to movement, acceleration, deceleration and momentum.
The user should feel like they are physically holding and moving a real glass tank filled with water.
The browser window itself must not rotate during ordinary dragging.
Add an optional separate tilt mode that allows the user to rotate the container using a modifier key.
6. Physical UI elements
Transform detached UI elements into independent physical objects.
Every floating card, icon, button and letter needs:

* Collision geometry.
* Mass.
* Gravity.
* Buoyancy.
* Water drag.
* Angular damping.
* Momentum.
* Rotation.
* Collision response.
* Partial submersion.

Use different densities for different objects.
Lightweight application icons should float near the surface.
Glass cards should be partially submerged.
Heavy metallic objects should slowly sink.
Headline letters should float, rotate, collide with one another and become partially submerged.
Use the same water velocity field to influence all floating objects so their movement feels connected to the liquid.
Avoid random independent animations.
7. Grab, throw and splash
Allow the user to directly grab individual UI elements.
The user should be able to:

* Grab a floating card.
* Pull it above the water.
* Drag it around the browser viewport.
* Throw it back into the aquarium.
* Push other floating elements underwater.
* Flick an icon across the tank.
* Drop a heavy object to create a localized splash.

Use pointer release velocity to determine throwing force.
When an object enters the water, displace the liquid and generate a splash proportional to its size, mass and impact velocity.
The user must also be able to move their mouse through the water to create ripples and localized currents.
8. Living underwater ecosystem
As the water fills the browser, gradually reveal a miniature underwater environment.
Include:

* Small realistic tropical fish.
* One distinctive orange fish that becomes the mascot of the experience.
* Underwater plants with flexible stems.
* Fine sand and small rocks.
* A tiny crab.
* Rising bubbles.
* Suspended particles.
* Dynamic underwater light rays.
* Animated caustic patterns.

Fish must have organic tail movement and natural swimming behavior.
They should swim around obstacles, avoid floating UI components and react when the user shakes the window.
Aquatic plants should bend in response to the same current affecting the water.
The ecosystem should be sophisticated and visually believable, not overly cartoonish.
9. Photorealistic water rendering
Create premium water rendering using custom shaders.
Include:

* Fresnel reflections.
* Physically inspired refraction.
* Dynamic surface normals.
* Depth-based absorption.
* Translucency.
* Underwater distortion.
* Specular highlights.
* Caustics.
* White foam on breaking wave crests.
* Realistic droplets with highlights.
* Soft volumetric underwater lighting.

The submerged parts of the UI must appear optically distorted through the water.
Objects crossing the water surface must have a believable waterline.
The water should be transparent near the surface and gradually become darker toward the bottom.
Avoid plastic-looking water, excessive glow and artificial transparency.
10. Unique surprise interactions
Add the following hidden interactions to make the experience memorable.
The trash can
When the user drags a floating application icon into the trash, the trash can fills with water and releases bubbles.
The fish
When the user clicks near a fish, it quickly swims away. When the water is calm, the orange fish occasionally approaches the cursor.
The music player
When the user plays music, subtle rhythmic ripples appear on the water surface.
The drain
Add a small drain control. When activated, create a visible vortex as the water drains toward the bottom.
The floating UI elements gradually descend as the water level decreases.
Reverse time
Add a restore interaction that drains the water and smoothly reconstructs the original interface.
All letters, buttons, cards and icons return to their exact initial positions.
Make the reconstruction satisfying, precise and cinematic.
11. Minimal interaction controls
Place a discreet translucent control panel outside the aquarium window so it remains accessible during the simulation.
Include:

* Trigger tsunami.
* Shake window.
* Tilt mode.
* Water level.
* Gravity intensity.
* Add floating object.
* Drain.
* Sound on/off.
* Reset.
* Replay demo.
* Fullscreen.

Add a “Demo Mode” that automatically performs a choreographed sequence of window movements, object throwing, wave interactions and restoration.
During Demo Mode, hide unnecessary controls to create a clean social media recording.
12. Sound design
Add subtle, realistic sound effects:

* Low rumbling before the wave.
* Water crashing against glass.
* Sloshing sounds linked to fluid movement.
* Object splashes.
* Underwater bubbling.
* Gentle ambient sound when the water settles.
* Satisfying interface restoration sounds.

Sound intensity should respond dynamically to the energy of the simulation.
Avoid repetitive or overly dramatic sound loops.
Audio must start only after user interaction.
13. Technical architecture
Use React, TypeScript and Vite.
Use Three.js/WebGL2 for visual rendering and Rapier for rigid-body physics.
For the fluid simulation, prioritize a GPU-accelerated 2D particle-based approach such as Position Based Fluids or SPH, rendered with a smooth reconstructed liquid surface and 2.5D depth shading.
The goal is to support both realistic sloshing and breaking waves.
A shallow-water heightfield may be used as a performance fallback, but it should not be the primary implementation if it prevents realistic wave overturning or detached liquid droplets.
Use custom GLSL shaders for liquid rendering.
Use a fixed simulation timestep with appropriate substeps for numerical stability.
Connect the rigid bodies and fluid simulation through buoyancy, drag, object displacement and local velocity sampling.
Use GSAP only for cinematic transitions, UI restoration and choreographed demo movements — never as a substitute for actual water physics.
Use real DOM elements for the initial interface, then transition detachable components into visually matching physics-driven representations.
Keep the simulation modular:

* Desktop window manager.
* Pointer and motion tracking.
* Fluid simulation.
* Rigid-body simulation.
* Fluid-object coupling.
* Water rendering.
* Particle effects.
* Underwater ecosystem.
* Audio engine.
* Demo choreography.
* UI restoration.

14. Performance requirements
Target smooth 60 FPS on capable desktop hardware.
Implement adaptive particle counts and rendering quality for weaker GPUs.
Avoid unnecessary React re-renders during the simulation.
Keep physics state separate from UI state.
Handle browser resizing without breaking the simulation.
Make the experience responsive, with desktop as the primary target.
Ensure no particles, objects or water escape the browser boundaries.
15. Social media recording mode
Create dedicated recording layouts for:

* 1920 × 1080 horizontal.
* 1080 × 1920 vertical.
* 1080 × 1080 square.

Keep the main aquarium interaction centered in every format.
Create an automatic 20-second cinematic demonstration:
0–2 seconds: Beautiful, ordinary desktop.
2–4 seconds: Click “Break the rules.”
4–7 seconds: Massive tsunami floods the window.
7–11 seconds: Drag and rapidly shake the window.
11–14 seconds: Grab a floating UI card and throw it into the water.
14–17 seconds: Reveal the underwater ecosystem and fish.
17–20 seconds: Activate the drain and reconstruct the original interface.
Create a seamless visual loop between the final and initial desktop states.
16. Non-negotiable quality rules

* No static water images.
* No prerecorded water animations.
* No flat blue overlays pretending to be water.
* No random floating objects disconnected from the simulation.
* No fake dragging interactions.
* No excessive neon effects.
* No generic dashboard aesthetic.
* No clipping outside the browser content area.
* No external camera movement during the window dragging interaction.
* No placeholder assets in the final experience.
* No unnecessary instructions obstructing the hero.

17. Implementation workflow
First build and validate a small functional water tank prototype with draggable window boundaries.
Verify that actual window acceleration produces convincing water inertia.
Next introduce a single floating rigid body and validate buoyancy, collisions, dragging and splashes.
Only after the physics are convincing, build the premium desktop UI and connect its components to the simulation.
Then introduce the tsunami, underwater ecosystem, sound effects, restore interaction and automatic recording mode.
Test each interaction in the browser.
Do not mark the project as complete if the water is merely decorative or if the objects do not physically react to window movement.
The final experience should feel like a real operating system trapped inside a glass aquarium.
Make it surprising, satisfying, realistic and memorable enough that viewers immediately want to try it themselves.
```

## 5. Bonus: the Winter Edition

Sent to Claude Code in the same project, so it extends what is there instead of starting again:

```text
In this project (our TideLab · Lost at Sea interactive 404 aquarium), let's take it even further with a Winter Edition:

Transform the existing desktop into a cinematic winter environment with a snowy landscape, realistic snowfall and frost around the browser window. Make the water gradually freeze, trapping the floating 404 numbers and UI elements inside transparent ice. Allow users to shake the browser window to crack the ice and gradually release the trapped elements. Add a thaw option to restore the original aquarium.

The snowy landscape is ready: `[your winter wallpaper]` (the same lake and mountains as today's wallpaper, in winter). Preserve the existing project and its functionality: the aquarium stays the default, winter is something you switch on. Only call it done once it's implemented and tested.
```

The winter wallpaper was made first, from the page's own landscape, as an image edit (the same lake and mountains under
snow), so the desktop changes season without changing place.

## 6. Bonus: mobile

```text
Next request, on top of the Winter Edition: Mobile Compatibility.

Make the entire experience responsive and fully interactive on mobile devices. Users should be able to drag the browser window, interact with the water, throw objects and break the ice using touch gestures. Optimize the physics and rendering for smooth mobile performance.

Preserve the existing project and its functionality: desktop must look and behave exactly as it does now (aquarium and Winter Edition). Only call it done once it's implemented and tested.
```

And the follow-up after the first mobile pass:

```text
Make sure the mobile version is well responsive. Normally there's no logo on mobile, and it should be a hero with a burger menu on top.
```

Today, on a phone the page fills the screen like a mobile website: the controls live in the burger menu, and shaking
the phone shakes the water and breaks the ice.
