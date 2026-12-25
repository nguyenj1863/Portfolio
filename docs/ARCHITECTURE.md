# Architecture

How the site works, for whoever changes it next. Every file named here starts with a comment that goes further. To change how something feels, go to [Where to adjust what](#where-to-adjust-what).

## The page

There is one route, `src/app/[[...slug]]/page.tsx`, rendered ahead of time for every entry and case study in `src/content/stops.ts`. Each address arrives with its own words, title, description and link preview, and works without JavaScript.

In the browser, `src/components/site/Experience.tsx` takes over. It turns gestures into steps, changes the address with the History API and starts the stage. Moving between stops loads no page.

A small script in `layout.tsx` runs before the first paint and leaves its decisions on `<html>`, where the stylesheet and `Experience` read them:

| Attribute | Meaning |
| --- | --- |
| `data-theme` | `dark` or `light`: the current stop's colours |
| `data-gl` | `on` when the stage may run. `off` without WebGL 2, with data saver, with `?nogl`, or when the stage fails; stills take its place. Absent without JavaScript |
| `data-intro` | The opening is about to play (`pending`) or playing, so the words wait |
| `data-paused` | The visitor paused the scenes in this tab |
| `data-stage` | `on` once the stage exists |

It also notes when the browser called back for its first frames (`window.__beats`): the browser's own pace, which [Resolution](#resolution) needs.

## One number

Where the visitor is along the row of ten stops is one number, `drive.row.x`. 0 is Home, 1 is Karbon, 1.5 is half way between Karbon and Kal-Polymers. Platforms, words, colours, the bars at the edges, the mark on the timeline, the camera and whatever flies from one stop to the next are all functions of it. Nothing about a transition is scheduled, which is why any of them can stop half way, turn round or go further.

- **`travel.ts`** moves `x`. A *journey* is a quintic from wherever `x` is now, at the speed and acceleration it has now, so a new journey replaces a running one without a jolt. One stop takes 0.78 s, all nine take 1.38 s. A *pull* leans the row by at most 0.17 stops and springs back when it is let go.
- **`drive.ts`** holds the row and, for each stop with several entries, which one is up. It works out the theme on both sides of the halftone front and where that front is. It has no DOM and no WebGL, and both the page and the stage read it.
- **`gesture.ts`** decides what a wheel means. About 116 px of travel is a step, less is a pull. One swipe is one step however long its momentum lasts. A new swipe during the old one's momentum is recognised by the flow of events (pixels per millisecond over the last 48 ms) climbing out of its trough. A single event's size is never used for that, because a browser that misses a frame hands over several events as one. Words that don't fit scroll first (`wordsScroll`): the list under the hand, then the column it stands in, and only then the row.

Each frame runs in this order (`src/lib/motion/ticker.ts`): the drive, then the page's own parts (`sync.ts`), then the stage.

## The stage

`stage.ts` owns one canvas for the whole visit. For every entry it keeps a *cell*: a round platform with a turntable set into it, a word of loose letters along the front, the sculpture, and the labels that float around it. Cells stand side by side, and entries that share a stop stand above one another. Moving on brings the next platform in along a curve while it rolls into place, and a long journey passes everything on the way.

`engine.ts` draws. One renderer, one scene and one camera serve all cells. Scene time stops when the visitor pauses. Real time keeps running, so moving between stops still works.

`camera.ts` is told what to frame, not where to stand: how tall the artwork is and from which angle it is seen. The distance and the lens shift follow from the room the page leaves between its bars, so any window size composes itself.

### What the visitor can take hold of

`pointer.ts` gives every press one owner. It asks, in order: a letter, a label, a part of the sculpture, and last the turntable. A press that hardly moves is a click. A press that moves belongs to its owner until it ends, even outside the window. On a touch screen a finger that sets off up or down turns the page, and letters and labels are lifted by resting on them for 150 ms.

| | What it does | Where |
| --- | --- | --- |
| **Letters** | Hinged at the foot and held up by a spring. They lean away from the pointer, topple like dominoes, hang from the point they are taken by, and fly, bounce and tumble when they are thrown. Every one of them ends up home | `letters.ts`, `physics.ts` |
| **Labels** | Each is tied by a spring to a spot that keeps moving. They fly out of the sculpture on arrival, lag behind when the platform moves, make room for each other and carry their name on both sides. A click shows what the technology was used for | `labels.ts`, `label.ts`, `rows.ts` |
| **Turntable** | Sideways turns the sculpture as far as the visitor likes; with a mouse, up and down tips the view within limits. It runs on when let go, rests for 2.4 s and comes back to the front | `turn.ts` |
| **Parts** | Whatever a scene offers: a crank, a claw, a record, a stamp | `scenes/*.ts` |

Everything the pointer can do with a sculpture is also an *action*, a plain HTML button that shows itself when a keyboard reaches it (`Artwork.tsx`). Space, Escape and other keys go to the sculpture first while the visitor is playing with it (`StageScene.key`), and to the page otherwise. Three sculptures have a small keyboard of their own (a part with `keys: true`): after a click on it, or while the pointer rests on it, what the visitor types goes there (`StageScene.type`). Arrow keys always move through the site, and Escape or nine quiet seconds end the typing.

Nothing on the page says that a sculpture can be turned, so one that nobody has touched for a few seconds turns a little and back by itself: once with a mouse, twice on a touch screen, never with reduced motion.

`physics.ts` is a small rigid-body solver, written for this site: boxes with corners that land and balls inside that knock, solved in steps of 1/240 s, so the motion is the same at any frame rate. While a platform travels, what is loose on it feels that as an acceleration.

`kern.ts` spaces the letters. Each glyph comes with its outline, measured when the models are packed, and neighbours move together by the empty room between them.

### Things that go along

Some neighbours hand something over (`handoffs.ts`, `flight.ts`): the receipt from Home becomes the first page Karbon's machine reads, a chart from Kal-Polymers becomes a support ticket, a ticket becomes a page to study, the question about it a text message, the mast's signal a shot, and a record the coaster under the last matcha. The two scenes say what it is and where it lies (`handover`). How it flies is a function of `x`.

### The ground

`room.ts` draws the floor and walls as thin lines that slide with the platforms. `platform.ts` draws the platform, its dial and the contact shadows. Every material asks one shader function, `envAt` in `shared.ts`, whether its pixel is on the dark or the light side of the halftone front, so the whole picture turns over together.

`veil.ts` blurs and dims the finished picture behind something that comes to the front, like the receipt.

## The page's own parts

| File | What it does |
| --- | --- |
| `Panel.tsx` | The words. The server renders the entry that was asked for, the others join once the page runs |
| `sync.ts` | Moves the words with their platform, colours the bars as the front passes, moves the mark on the timeline. It writes only to the elements that move: a property that others inherit costs more than drawing both scenes |
| `Timeline.tsx`, `TopBar.tsx` | Every section by name, two indexes, and the ways to reach John. On a phone: the section's name, its place, previous and next, and an index that opens |
| `Preview.tsx` | One card for every link with a `data-preview`; what it shows is in `src/content/previews.ts` |
| `CaseStudy.tsx`, `src/content/studies` | Case studies slide over the stage. `Stage.makeRoom` moves the picture over and slows it down, and `resting` stops the drawing once a study covers all of it. The page behind is `inert` |
| `Receipt.tsx`, `lib/receipt.ts` | The open receipt. The paper is on the stage, the real links lie exactly over its print |
| `Music.tsx`, `lib/shelf.ts` | The words beside the crate. Either side can pick an album, both follow |

The figures inside the case studies run the projects' own rules (`src/lib/study`): the review schedule, the check for made-up quotes, the check-in's question tree and the jump rule. They are plain functions with tests.

If the words don't fit the window, their column scrolls first (`[data-scroll]`), and a new gesture at its end turns the page.

## The opening

The clock is `OPEN` in `stage.ts`. The room's lines draw themselves, the platform rises, the letters fall onto it, the matcha station puts itself together, and the words and the navigation follow. The navigation works after 1.6 s, while the ice is still settling.

It plays on a normal visit to `/`: not on other addresses, not when going back, not with reduced motion or a paused tab, and not on a connection the browser calls 2G or 3G. If the letters or the scene are late, the clock waits for them, but the words come after 1.6 s whatever is missing. If the stage itself is late, the stylesheet shows the words and the stage plays its part around them.

## Drawing

Four treatments, in `src/lib/stage/stipple/`. The [art direction](ART_DIRECTION.md) says when to use which.

- **Dots** (`sample.ts`, `materials.ts`, `dotted.ts`). Points are spread over a mesh by area and ranked so that any first part of the list is evenly spaced. Light decides how many of them show, so tone comes from density. The mesh itself is drawn underneath in the page's colour and hides what is behind it. Sampling runs in web workers and is the same on every visit.
- **Solid** (`createSolidMaterial`): letters, rubber, steel, buttons, whatever carries weight.
- **Glass** (`glass.ts`): edges and reflections only, with the drink and the ice inside.
- **Pictures in their own colours** (`picture.ts`, `sleeve.ts`): screens, print, album covers. No dots, no theme and no filter. In the crate one draw call shows all forty sleeves. Their backs are printed the first time the crate is turned.

`wire.ts` draws a mesh as lines of even width, for This Website. `fx.ts` has the pouring stream, the whirlpool and loose particles.

`scenes/kit.ts` puts these on a model. Every part of a Blender model names its look (`LOOKS`), and `Kit.load` dresses it, so all machines and buildings belong to one world.

## Loading

As the page's first script runs, it asks for the stage's code and the models of the scene that is wanted first (`models.ts`). After that the stage builds one scene at a time, nearest first, and only while nothing moves. Every scene stays once it is built: memory levels off after the first round, and coming back is instant.

A scene that is built ahead is also handed to the graphics card ahead, a little per frame (`Stage.warm`): its textures, its buffers, and a draw of each of its shapes into a single pixel. Without that its first appearance would stall.

Models are compressed twice, with meshopt and with gzip, because hosts compress text on the way and not `.glb` files. `assets.ts` undoes both.

### Resolution

`engine.ts` picks a tier once: touch screens and small machines get wider dots, a lower pixel ratio and no antialiasing. After that `pace.ts` lowers the resolution only while that really makes frames quicker, and brings it back. A browser that caps itself (an iPhone saving power draws 30 frames a second) keeps its full sharpness.

## When something goes wrong

| Problem | What the visitor gets |
| --- | --- |
| No JavaScript | Every stop and case study as its own page, linked by the timeline |
| No WebGL 2, data saver, or the stage's code fails | Stills in place of the stage |
| A shader that the driver refuses, or 30 frames in a row that can't be drawn | The same |
| One model won't load | That stop's still. The other stops keep their scenes |
| The browser takes the graphics context away | Stills after two seconds, the stage again if the context returns |
| A worker's script never arrives | Its points are sampled on the main thread |
| The lettering won't load | The same page without the word on the platform |
| An album's large cover won't load | Its smaller one from the shared sheet stays on the sleeve |
| Reduced motion | Nothing travels: the picture fades out, changes and fades in. Scenes stand finished, letters don't lean and labels don't float, and everything can still be read, turned and opened |

## Where to adjust what

| To change | Look at |
| --- | --- |
| How long a journey takes | `journeyTime` in `travel.ts` |
| How far a partial scroll moves, how it follows and springs back | `GIVE`, `FOLLOW`, `RETURN` in `travel.ts` |
| How much scrolling makes a step | `threshold`, `quiet`, `minGap` in `gesture.ts`; a new swipe inside an old one: `FLOW` |
| How far a finger swipes for a step | `swipeStep` in `gesture.ts` |
| Drag sensitivity, spin, rest and return of the sculpture | `DRAG`, `FASTEST`, `REST`, `HOME` in `turn.ts`; half a turn is one drag across the platform (`turning` in `stage.ts`) |
| Limits of the vertical tilt | `LOW`, `HIGH`, `GIVE` in `turn.ts` |
| How a letter leans, how far away it feels the pointer, when it falls | `K_LEAN`, `C_LEAN`, `REACH`, `SHOVE`, `TOPPLE` in `letters.ts` |
| Spacing of the letters | `TRACK` in `letters.ts`; how much open shapes close up: `kern.ts` |
| Gravity, bounce, friction, top speeds | `GRAVITY`, `RESTITUTION`, `FRICTION`, `V_MAX`, `W_MAX` in `physics.ts` |
| Springs of the labels | `f` (Hz) and `z` (damping) in `Labels.update` |
| Where a stop's labels float | `spots` of the entry in `stops.ts` |
| When a press becomes a drag, or a rest lifts something | `SLOP_*`, `LIFT` in `pointer.ts` |
| Camera angle, lens and height | `VIEW`, `VIEW_COMPACT` in `camera.ts`; one stop: `view()` of its scene |
| Size of the platform and its lettering | `WIDE`, `COMPACT` in `platform.ts` |
| The opening | `OPEN` in `stage.ts` |
| The sculpture's own little turn | `INVITE`, `INVITE_HOME` in `stage.ts` |
| Where the halftone front starts and ends | `FRONT_FROM`, `FRONT_TO` in `drive.ts` |
| Colours | `palette.ts` for the stage, the top of `globals.css` for the page |
| How rubber, steel, shells and paper look | `LOOKS` and `TONE` in `scenes/kit.ts` |
| Dot spacing and resolution per device | `TIERS` in `engine.ts` |
| Previews: how long before they appear | `WAIT`, `NEXT` in `Preview.tsx` |
| A scene's own timing and springs | the constants at the top of its file in `scenes/` |

## Models

`assets-src/blender/stage` holds one script per model. They share `kit.py`, which uses the same metres and axes as the scenes, so a number in one is the same number in the other. A script names each part, gives it a look and the point it turns about, and bakes ambient occlusion. **Part names are the contract** with the scene. `hit_*` parts are invisible and only catch the pointer.

`npm run models` packs every fresh `.glb` into the `.glb.gz` that is shipped, and refuses to write if a node moved. For the lettering it also measures each letter's outline and leaves out the letters no stop needs.

## Adding a scene

1. Add an entry to a stop in `src/content/stops.ts` with a new `SceneKey`, the word for the platform, its technologies and an `art` line that describes the picture.
2. Write a Blender script that starts from an existing one, export the model and run `npm run models`.
3. List the model in `models.ts` and register the scene in `scenes/index.ts`.
4. Write `scenes/<key>.ts` with the interface in `scenes/types.ts`. `karbon.ts` is a good one to read first. It has to look finished from its first frame, because visitors travelling past see it go by, and come to life in `enter`.
5. Give every part a `hint`, and everything the pointer can do an `action` for the keyboard.
6. Turn it all the way round. The back is seen too.
7. Free every texture and geometry it makes in `dispose`.
8. Check it at 1440 × 900, 1024 × 768 and 390 × 844, with reduced motion, with `?nogl`, and as the neighbour of a long journey.
9. Run `npm test`, then `npm run stills -- --only <key>` and `npm run cards -- --only <key>`.

## Tests

`npm test` runs plain Node tests over everything that has no DOM: travel, gestures, the drive, the turntable, the physics, letter spacing, label rows, the flights between stops, resolution, the case studies' rules, previews, albums, the receipt, the shipped models and the wording of the site.

In the browser, `window.__stage` is the running stage: `current`, `cells`, `actions`, `showTech(id)`, `spin(v)`, and `engine` with `stats`, `paused` and `timeScale`. `?nointro`, `?nogl` and `?quality=low|medium|high` change how the page starts.
