# Architecture

How the site works, for whoever changes it next. Every file named here starts with a comment that goes further.

## The page

There is one route, `src/app/[[...slug]]/page.tsx`, rendered ahead of time for every entry in `src/content/stops.ts`. Each address therefore arrives with its own words, title, description and link preview, and works without JavaScript.

In the browser, `src/components/site/Experience.tsx` takes over. It owns the canvas, turns gestures into steps, changes the address with the History API, and tells the stage what to show. `Panel.tsx` holds the words, `Timeline.tsx` the stops along the bottom and the pause button. Moving between stops loads no page: all the words are already in the bundle.

A small script in `layout.tsx` runs before the first paint and leaves its decisions on `<html>`, where the stylesheet and `Experience` read them:

| Attribute | Meaning |
| --- | --- |
| `data-theme` | `dark` or `light`: the current stop's colours |
| `data-gl` | `on` when the stage may run; `off` without WebGL 2, with data saver, with `?nogl`, or when the stage fails. `off` shows the stills |
| `data-intro` | The opening is about to play (`pending`) or playing, so the words wait. Absent otherwise |
| `data-paused` | The visitor paused the scenes in this tab |
| `data-stage` | `on` once the stage exists |

It also notes when the browser called back for its first frames (`window.__beats`), which shows how fast this browser draws when it has nothing to wait for. [Tiers](#tiers) says why that matters.

## The stage

`src/lib/stage/stage.ts` creates everything visible in 3D, once, and keeps it: the grid room, the plinth, the words on it, and a slot for each scene. `engine.ts` holds the renderer and draws the frame, `camera.ts` the camera.

One `requestAnimationFrame` loop drives the site (`src/lib/motion/ticker.ts`). In each frame the engine

1. updates the stage: the opening if it is playing, the change under way, each visible scene, the letters;
2. moves the camera;
3. writes the uniforms every material shares (time, theme, wave, light directions, pixel size);
4. draws, and measures how long the frame took.

There are two clocks. Scene time stops when the visitor pauses. Real time keeps running, so that changing stops, which the visitor asks for, still works.

### Changing stops

`stage.show(shot, direction)` takes a scene, a word and a theme. Nothing is scheduled. Each part has a target and moves toward it every frame:

| Part | What it does | Time |
| --- | --- | --- |
| Leaving scene | Its dots scatter and thin out | 0.38 s |
| Arriving scene | Its dots gather, starting 0.18 s in | 0.52 s |
| Word | Old letters tip back into the plinth one after another; new ones rise | springs |
| Theme | A halftone wave crosses from corner to corner, turning everything it passes | 0.68 s |
| Camera | Glides to the scene's framing | spring |
| Words on the page | The old panel fades in its own colours; the new one rises line by line | 0.28 s, then 0.6 s |

The links and buttons at the top and bottom are HTML, out of the wave's reach, but they stand on the ground it changes. So `Experience` asks the stage when the wave will be over each of them (`waveReaches`; the timetable is in `wave.ts`) and the stylesheet delays that element's colour by as much. Without the stage they turn with the page's background.

Asking for another stop halfway changes the targets and nothing else. A wave that is still crossing runs back, a half-gathered scene scatters again, and stops that were only passed through never show their words.

With reduced motion none of this moves. The canvas fades out in 0.14 s, everything is put in place while nothing shows, and it fades back in over 0.22 s.

### The opening

`intro.ts` holds the knot of 33,000 points and the timetable (`INTRO`). The knot forms, contracts at 1.5 s, and at 1.92 s collapses into one point. The homepage's own dots then burst out of that point and land where they belong, so the knot becomes the drink. The room opens, the letters climb onto the plinth, and the words arrive at 3 s.

It plays only on a normal visit to `/`: not on other addresses, not when going back, not with reduced motion or a paused tab, and not on 2G or 3G, where the models couldn't arrive in time. If the homepage's scene is late the knot waits for it, at most 1.4 s. A click, key or swipe during the opening is ignored rather than saved up, and two failsafes (one in the stylesheet, one in `Experience`) show the words if the script stalls.

## Drawing in dots

`src/lib/stage/stipple/` turns a mesh into a drawing.

**Sampling** (`sample.ts`, run in web workers by `pool.ts`). Points are spread over the surface in proportion to area, then ranked so that any first part of the list is evenly spaced: the first 30% of the points cover the object as well as all of them, only more thinly. The same model and seed always give the same dots, and nothing is resampled while the page runs.

**Drawing** (`materials.ts`). Each object has up to three layers:

- *paper*, the mesh itself in the page's colour, which hides whatever is behind it;
- *dots*, the points, lit in the vertex shader. Light decides how much ink a point's surrounding carries, and the point shows if its rank is below that. On dark pages bright surfaces collect dots, on light pages shadows do;
- *ink*, an optional outline of constant width.

Because tone comes from how many dots show, not from grey dots, objects keep their shape at any size, and a slower device simply gets wider spacing. Options cover glass (dots gather at the edges), textures (a page, an album cover), accent colour, and tones painted in Blender.

**Colour.** Every material asks one function, `envAt`, whether its pixel is in the dark or the light theme. While a wave crosses, the answer differs from pixel to pixel, which is why the whole picture turns over together.

`liquid.ts` draws the milk and matcha as one liquid with a field that says how green it is at each point. `fx.ts` has the pouring stream and loose particles.

## Scenes

A scene (`src/lib/stage/scenes/<key>.ts`) loads its model, dots it, and exposes the small interface in `scenes/types.ts`:

- `enter(mode)`: `first` plays the whole story, `again` starts from the finished picture, `still` shows it without action, `intro` continues from the opening;
- `setPresence(appear, scatter)`: how assembled it is;
- `update(dt, t)`: one frame, called only while it is visible;
- `pose(compact)`: how the camera should frame it, on wide and on tall screens;
- optionally `pickables`, `hover`, `pick` and `castShadows`;
- `dispose()`.

Most scenes compute their pose from a sequence time and a table of moments (`T`). That makes any moment reachable directly: a later visit starts at the end, and a capture can ask for second 3.4.

Shared parts: `techobjects.ts` (the floating technology names), `label.ts` (crisp words and icons on objects), `paper.ts` (scanned pages, all invented), `annotate.ts` (dotted boxes and leads), `scenes/motion.ts` (easing and pose tracks), `scenes/shapes.ts`.

### The camera

A pose says what to frame, not where the camera is: a target, a viewing direction, the box that must fit, the share of the window it may fill, and an offset that leaves room for the words. The distance is worked out from the window every frame, so resizing recomposes the picture at once.

### Loading and memory

Each scene is its own bundle and its own model file (`scenes/index.ts`). The stage builds one scene at a time, the current one first, then its neighbours. Its shaders are compiled before the first draw where the browser can do that in the background. A scene that is neither current nor a neighbour is freed three seconds after it leaves, textures included.

### Tiers

`pickTier` in `engine.ts` chooses once, when the stage starts:

| Tier | Chosen for | Pixel ratio up to | Antialiasing | Dot spacing |
| --- | --- | --- | --- | --- |
| low | touch screens, or at most 4 cores or 4 GB | 1.5 | no | 1.45× |
| medium | the rest | 1.75 | yes | 1.15× |
| high | 8 cores or more and a window at least 1280 px wide | 2 | yes | 1× |

After that, `pace.ts` decides the resolution from the time between frames, about once a second:

- Frames up to 22 ms are fine. Longer ones for two seconds in a row bring a step down: 85%, 70%, then 55%.
- **A step down has to pay off.** If two steps don't shorten the frames, the graphics chip isn't the limit, and full sharpness returns. A busy main thread looks like this, and so does a browser that caps itself: an iPhone saving power draws 30 frames a second whatever is on the page.
- A cap that was there from the start never costs anything, because `__beats` has already shown it. The stage holds its second frame until six callbacks are known, which takes no time on most loads and 80 ms at most at 60 Hz.
- Once frames keep up again, a step up is tried and undone if they lengthen. Each failed try doubles the wait before the next.

`tests/pace.test.mjs` runs it against made-up machines: slow, capped, busy, and slow for a while.

## Input

`gesture.ts` turns a stream of wheel events into single steps. One swipe moves one stop however long its momentum runs, a second swipe is recognised at once, and reversing works immediately. It is plain code without a DOM, tested in `tests/gesture.test.mjs`.

If the words don't fit, their panel scrolls first, by wheel, touch or arrow keys, and a new gesture at its end turns the page.

## When something goes wrong

| Problem | What the visitor gets |
| --- | --- |
| No JavaScript | Every stop as its own page, linked by the timeline |
| No WebGL 2, data saver, or the stage's code fails | Stills instead of the stage |
| One model won't load | That stop's still; the other stops keep their scenes |
| The browser takes the graphics context away | Stills after two seconds, the stage again if the context returns |
| A worker's script never arrives | Its points are sampled on the main thread |
| The lettering won't load | The same page without the word on the plinth |
| Last.fm or its key is missing | "Last.fm isn't answering right now", and a favourite album on the sleeve |

## Models

All models come from the scripts in `assets-src/blender/stage`, which share `lib.py`. A script builds each part at the point it turns about, bakes ambient occlusion into vertex colours, and exports a `.glb`. **Object names are the contract**: the scene decides by name how each part is drawn and moved, and every script's docstring lists its names.

`npm run models` compresses the exports with meshopt. It leaves positions and transforms exact, because parts pivot on their nodes, and refuses to write if a node moved. `npm run stills` and `npm run cards` then photograph the running site for the no-WebGL images and the link previews.

## Adding a scene

1. Add an entry to a stop in `src/content/stops.ts`, with a new `SceneKey`, the word for the plinth and an `art` line describing the picture.
2. Write a Blender script that starts from an existing one, export the model, and run `npm run models -- <key>`.
3. Write `src/lib/stage/scenes/<key>.ts`. `karbon.ts` is a good one to copy. Free every texture and geometry you create in `dispose`.
4. Register it in `scenes/index.ts`.
5. Compose both poses, wide and tall, and check 1440 × 900, 1024 × 768, 390 × 844 and 360 × 640.
6. Give it a finished picture for `still` and check it with reduced motion on.
7. Run `npm test`, then `npm run stills -- --only <key>` and `npm run cards -- --only <key>`.

`window.__stage` exposes the running stage in the console: the current scene, `engine.stats`, `engine.timeScale` to slow time down, and `engine.fixedStep` to step it. In development, `/lab` shows the dot renderer on its own.
