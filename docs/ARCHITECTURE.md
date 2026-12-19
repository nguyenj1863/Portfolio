# Architecture

This document explains how the studio works: what runs when, who owns what, and why it is built this way. For the visual rules and each scene's story, see [ART_DIRECTION.md](ART_DIRECTION.md). For the numbers, see [PERFORMANCE.md](PERFORMANCE.md). Setup and content editing are in the [README](../README.md).

## The page comes first

Every fact on the site is HTML in reading order. The homepage (`src/app/page.tsx`) is a list of tracks: the intro, four jobs, five projects, About and Contact. Each block that has a scene carries `data-chapter="<id>"`. The canvas is `aria-hidden`, and nothing it shows is needed to understand the page. Two routes leave the studio out entirely: `/overview`, one quiet page for recruiters, and `/work/[slug]`, a case study per project. Both are static.

## Starting up

1. **Before first paint.** The server's HTML says `data-studio="off"`. An inline script in `layout.tsx` sets it to `loading` wherever a studio is expected: WebGL 2 is present, `?nogl` is absent, and the connection doesn't ask to save data. The page is therefore laid out for the studio before the rest of the JavaScript arrives, and nothing shifts when it does. The script also sets `data-intro="pending"` when the opening sequence will play, which holds the intro's words back.
2. **Deciding.** `StudioProvider` checks the same conditions. When the studio can't run, the page stays as it is and each chapter shows a still. Otherwise it imports the studio (three.js and the studio code come in their own chunk, so visitors without WebGL never download them) and starts an `Engine` and a `Studio` on the one canvas.
3. **Loading.** `Studio.load()` fetches three models in parallel: John (a lighter version on the low tier), the deck and the lettering. It then builds the cast. The stage stays hidden until every shader it needs has been compiled (see "No stalls" below), and only then does `data-studio` become `on`. A failed load sets the status to `failed`, and the stills come back.
4. **The opening sequence** (`intro.ts`, about 5 s) plays once per session, only when the visit starts at the top of the homepage, never on a deep link and never with reduced motion. When it plays, the canvas is shown at once: a particle knot runs while the models load and holds until they are in. On a slow connection the words still come in 5.2 s after the visit started (`data-intro="late"`), and the sequence lands behind them. If the studio's code arrives more than 4 s into the visit, the sequence is skipped. A button skips it at any time.

## The frame

- **One loop.** `lib/motion/ticker.ts` runs one `requestAnimationFrame` loop for the whole site, so DOM motion and WebGL share the same `dt` in the same frame. The order is motion writes, then layout reads, then render. The loop stops while the tab is hidden.
- **The engine's frame.** Units (deck, character, lettering, cable, the chapter's set) update in a fixed order. Then the camera settles and the scene renders (the key light's shadow map first), followed by the wipe overlay when a wipe is running and a foreground pass for whatever flies past the lens.
- **Pause.** The bottom bar's pause button stops time: `dt` is zero and the shared time uniform freezes, so everything holds still (WCAG 2.2.2).
- **Adaptive resolution.** The engine keeps a moving average of the frame time. After 2 s above 22 ms it lowers the pixel ratio in steps of 15% of its starting value, down to 55%. After 6 s under 13 ms it steps back up by 10%.

## Chapters

There are twelve chapters: home, four jobs, five projects, About and Contact. Each one (in `chapters.ts`) has:

- a light or dark theme (`content/themes.ts`, shared with the DOM);
- the word the lettering spells and the record's label;
- two camera framings, wide and compact;
- its set;
- `enter`, `exit`, `update` and `anticipate` hooks.

Each chapter's behaviour lives in `scenes/<name>.ts`.

**Choosing the chapter.** `Director` watches which `[data-chapter]` block crosses the middle of the viewport and calls `Studio.go()`. It only listens to scrolling and never drives it. It also writes the scroll progress through the tracks to `--play`, the playhead on the bottom bar.

**Changing chapter.** For the first 160 ms the old chapter anticipates the change (a wind-up), and then one of three transitions runs:

| From → to | Transition | Length |
| --- | --- | --- |
| Most changes | The frame is frozen into a texture, which dissolves as a halftone ring spreading out from the record, over the new scene | 0.8 s |
| Experience ↔ projects | A page of the next side's tracklist lifts off the record and flies at the lens. The chapter changes while the page covers the view | 0.74 s |
| Project → project | A record sleeve with the next title slides across. Ahead of it the old frame shows (an edge wipe), behind it the new scene | 0.8 s |
| Any, with reduced motion | A cross-fade | 0.22 s |

A new target during a transition replaces the pending one. Nothing queues, and the visitor can always keep scrolling.

**Sets** (`scenes/set.ts`) are pressed out of the turntable: each piece springs up in a ripple that starts at the record, and on leave they sink back from the outside in. When a set starts to leave, its chapter has already handed the shared cast (deck, John, lettering and camera) to the next one. The leaving set keeps ticking "hushed" (`Studio.hushed`): it can fade its own pieces, but anything it does to the shared ones is ignored.

**Building ahead.** Once a chapter has settled (no intro, no transition, 1.2 s in), the studio builds the first set that hasn't been built yet: the next chapter's, then the one after that, then the previous one. It works in idle time, one set at a time, and compiles each set's shaders as it goes. A set the visitor reaches before it is ready waits, hidden, for its shaders, instead of stalling the page.

## Camera

`camera.ts` describes a pose by what it frames, not by where the camera is:

- a target;
- a viewing direction;
- the box that must fit, and how much of the viewport it may use;
- a lens shift, so the subject can sit off-centre without the perspective turning sideways.

The distance is solved every frame from the current aspect ratio, so resizing the window reflows the composition at once, while pose changes glide on springs. The pointer adds a small parallax.

Each chapter has a **wide** framing, with the words in a column beside the studio, and a **compact** one for windows narrower than 1024 px (phones, tablets), with the words on a sheet below it. The compact framings were composed on a 390×844 screen. A compact screen that is wider for its height is framed as if it were no wider than that, so whatever clears the words on that phone clears them on every compact screen.

The wide framings were composed on a 1440×900 window, and the same two rules apply to them:

- A window wider for its height than 16:10 is framed as if it were 16:10. Without this rule the subject grows with the width, and at 16:9 the lettering runs under the nav.
- The top bar and the nav keep their size in pixels. On a window shorter than 900 px they take a larger share of it, so the subject shrinks with the band left between them.

A wide framing can also name where the words column ends (`panelEdge`), and the subject is kept clear of it.

Each wide framing keeps the lettering at least 24 px above the nav's labels at 1440×900, keeps John's head clear of the top, and keeps the set out from under the labels and the words. This holds over the scene's whole loop, both with full motion and with reduced motion. Reduced motion matters for Chromaticity, where John holds the top of his jump, and that framing is zoomed out further to leave him headroom.

## The character

- **Rig** (`rig.ts`). Poses are written in the character's own space: `head: [12, 0, 0]` tips the head 12° about his X axis, however Blender oriented the bone. Arms reach their targets by two-bone IK, fingers curl about axes derived from the rest pose, and spring bones (hair clumps, headphone cups) lag behind the head.
- **Behaviour** (`actor.ts`) is composed each frame from layers:
  - the stance (the scene's base posture);
  - procedural life (breathing, nodding, taps, sway);
  - authored clips (each chapter exports its own, crossfaded and interruptible, one leading at a time);
  - attention, where his head and eyes go by priority: the visitor, the nav item under the pointer, or a prop;
  - the face, with expression springs, blinks and morph targets.
- **Sockets.** Empties in the model (`socket_grip_L`, `socket_ear_L`, `socket_neck` and others) mark where props attach. Scenes read them after the pose is solved (the set's `late` hook), so a handset stays in his hand however the clip moves it.
- **The cable** (`cable.ts`) is a Verlet rope pinned to his left ear cup and the jack on the deck. It sags, swings and slides over his shoulder and the deck instead of passing through them.

## The deck and the lettering

- **The deck** (`deck.ts`) is simulated, not keyframed. The platter has a motor, inertia, hand drag and scratching. The tonearm's angle is solved so the stylus lands on a chosen groove. Each chapter paints its record label on a canvas.
- **The lettering** (`letters.ts`) is set from one glyph mesh per character (`letters.glb`), and every letter has its own springs. The letters are clipped by the deck's ledge, so they rise out of it instead of fading in, and a new word can interrupt an old one mid-flight.

## The look

`materials.ts` replaces every material in the models by name with one stylised shader family:

- **Light.** Real shadow maps from one key light, ambient occlusion baked in Blender (the `AO` vertex colour) and a hemisphere fill, stepped into three tones whose terminators dissolve into a screen-space halftone.
- **Surfaces.** Each family responds differently: matte skin and fabric, a sheen ring on hair, groove highlights on vinyl, a stepped environment on chrome.
- **Outlines.** Silhouettes get an inked outline: a back-face hull pushed out along smoothed normals. The width is constant in screen pixels. The normals are welded at load through a hash of quantised positions, so the hull doesn't split at hard edges.
- **Selective colour.** Everything is greyscale except what is being acted on. The record label and the stylus take their saturation from springs, so the orange can travel between them and on to a scene's prop (stylus, groove, playhead, prop). Chromaticity may use cyan, magenta and yellow, GreenShift uses green, and album covers bring natural colour into About. See [ART_DIRECTION.md](ART_DIRECTION.md).
- **Themes.** Chapters alternate light and dark. One theme uniform and the clear colour ease between the two, and the DOM switches with them.
- **The room** (`room.ts`) is a single shader: a perspective grid with anti-aliased lines that receives the key light's shadows. The opening sequence drives two of its uniforms to draw the grid out from the centre and straighten it from a flat screen grid into the room.

## No stalls

Chrome on Windows (ANGLE over Direct3D 11) builds a shader on its first use, and the main thread waits for it. Measured, that was 1.2 s when the models landed and 1.0 s on the first chapter change. What prevents it:

- **Compiling off the main thread.** `Engine.precompile` uses `renderer.compileAsync` (KHR_parallel_shader_compile) on everything about to be drawn. Each object is compiled twice: once for the screen and once for the wipe's snapshot target, which renders in linear colour and needs its own variant of every program.
- **Clipping planes.** `compile()` can't see a material's own clipping planes, which change the program, so materials with planes (the lettering) are compiled with as many planes set on the renderer.
- **Probe letters.** Words are built after load, so hidden probe letters (one per distinct glyph vertex layout) let the lettering's programs be compiled early and keep them alive between words.
- **Float joint indices.** John's joint indices are converted to floats at load. As integers, Direct3D needs a converting variant of every skinned shader, built at first draw and out of reach of any precompile.
- **Bind-pose bounds.** Skinned meshes take their bounding spheres from the bind pose. Otherwise three.js skins every vertex on the CPU to sort them on the first frame.
- **Shader logs** are read back only in development; reading them is a synchronous round trip to the GPU.

## Tiers

| Tier | Chosen when | Pixel ratio cap | Shadow map | Antialiasing | John |
| --- | --- | --- | --- | --- | --- |
| low | coarse pointer, 4 or fewer cores, or 4 GB or less of memory | 1.25 | 1024 | off | `john-lo.glb` (104k triangles) |
| medium | everything else | 1.75 | 2048 | on | `john.glb` (147k triangles) |
| high | 8 or more cores and a window at least 1280 px wide | 2 | 2048 | on | `john.glb` |

`?quality=` overrides the choice. John is drawn three times a frame (his mesh, its outline and his shadow), so he is most of the scene's triangles. The low tier's model halves his head and thins his headphones, trousers, shoes and strap. The This Website scene renders its live feed at 30 Hz, or 15 Hz on the low tier.

## When the studio can't run

- **Stills.** Without WebGL 2, with save-data, with `?nogl`, or after a failed load, every chapter shows a still of its own set where the studio would have stood (`components/studio/Still.tsx`). `npm run stills` renders them from the dev server. Each set is drawn twice, over black and over white, and the difference between the two gives every pixel's coverage. That yields a clean cut-out that sits on either theme. Each still is written at two widths, and the browser picks one.
- **Reduced motion.** The opening sequence never plays, chapter changes are 0.22 s cross-fades, the pointer parallax is off, and John's idle motion is cut to a quarter, with no jiggle.
- **`/overview`.** Everything on one page with no studio at all.

## The asset pipeline

1. **Blender builds** (`assets-src/blender/studio/build_*.py`, Blender 5.2, headless). Everything is built procedurally: the character, a rigged and weighted skin with face meshes that carry the expressions as morph targets; the turntable; and the glyphs. Node and material names are the contract with the runtime, and each script's docstring lists it.
2. **`npm run models`** (`scripts/optimize-models.mjs`).
   - **Compression.** Vertices are reordered; normals become 8-bit octahedral; the AO colours and skin weights become 8-bit; and every buffer is meshopt-compressed.
   - **What stays exact.** Positions are deliberately not quantised: the lettering reuses each glyph's geometry without its node, and the deck's moving parts pivot on their nodes, so the usual position quantisation (which folds a scale and offset into the node) would break both. The script refuses to write if a node, transform or skin changed.
   - **The low tier's John.** It writes `john-lo.glb` with meshoptimizer's simplifier. The hair, arms and shirt stay whole: they sit within a millimetre of other surfaces, and in tests, thinning them let a hair strand or the shirt's outline show through the skin.
3. **`npm run stills`** re-renders the stills after any change to a set.

## Adding a chapter

1. Add its id to `ChapterId` and give it a theme in `src/content/themes.ts`.
2. Write `src/lib/studio/scenes/<name>.ts`. It needs a set (extend `Set` from `scenes/set.ts`), the `enter`/`exit` functions, wide and compact framings, and the chapter's clips.
3. Add its entry to `CHAPTERS` in `chapters.ts`, with its title, label, framings, set and hooks. Then add its clips to the clip lookup in `Studio`.
4. Mark its block on the page with `data-chapter="<id>"`. Job and project entries get this from their content's `chapter` field.
5. Render its still with `npm run stills -- --only <id>`, then check the framing at a phone size, at 1440×900 and at 16:9, over the scene's whole loop. The words and the nav's labels must stay clear of the set, and the lettering must stay above the nav.

## Known limitations

- The studio needs WebGL 2. Browsers with only WebGL 1 get the stills.
- On a phone held sideways, the studio and the words share a very short screen. Everything still works, but it is tight.
- On a wide window much squarer than 16:10 (4:3, 5:4), the studio keeps to the width beside the words, so it stands smaller, with more empty space above and below it.
- On wide screens the top bar and the nav have no backdrop, so while scrolling, the words pass under them for a moment. On phones each bar stands on a fade.
- The stills are at most 1400 px wide, so they soften on very large, dense screens.
- The Guelph scene's phone cord starts as empty geometry and is replaced at runtime, so the warm-up compiles a few programs for the empty version. This costs a little time while warming up and nothing later.
- Every measurement so far comes from one Windows laptop and emulated phones. See [PERFORMANCE.md](PERFORMANCE.md).
