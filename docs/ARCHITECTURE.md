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
| `data-intro` | The opening will play: the first normal visit to `/` in this tab, or a reload of it |
| `data-paused` | The visitor paused the scenes in this tab |
| `data-stage` | `on` while the stage exists |

It also notes when the browser called back for its first frames (`window.__beats`): the browser's own pace, which [Resolution](#resolution) needs.

## One number

Where the visitor is along the row of ten stops is one number, `drive.row.x`. 0 is Home, 1 is Karbon, 1.5 is half way between Karbon and Kal-Polymers. Platforms, words, colours, the bars at the edges, the mark on the timeline and the camera are all functions of it. Nothing about a transition is scheduled, which is why any of them can stop half way, turn round or go further.

- **`travel.ts`** moves `x`. A *journey* is a quintic from wherever `x` is now, at the speed and acceleration it has now, so a new journey replaces a running one without a jolt. One stop takes 0.68 s, all nine take 1.14 s. A *pull* leans the row by at most 0.17 stops and springs back when it is let go.
- **`drive.ts`** holds the row and, for each stop with several entries, which one is up. It works out the theme on both sides of the halftone front and where that front is. It has no DOM and no WebGL, and both the page and the stage read it.
- **`gesture.ts`** decides what a wheel means. One notch of a mouse wheel (100 px) is a step, less is a pull. One swipe is one step however long its momentum lasts. A new swipe during the old one's momentum is recognised by the flow of events (pixels per millisecond over the last 48 ms) climbing out of its trough. A single event's size is never used for that, because a browser that misses a frame hands over several events as one. Words that don't fit scroll first (`wordsScroll`), and a new gesture at their end turns the page.

Each frame runs in this order (`src/lib/motion/ticker.ts`): the drive, then the page's own parts (`sync.ts`), then the stage.

## The stage

`stage.ts` owns one canvas for the whole visit. For every entry it keeps a *cell*: a round platform with a turntable set into it, a title of solid letters along the front, the sculpture, and the nameplates that float around it. Cells stand side by side, and entries that share a stop stand above one another. Moving on brings the next platform in along a curve while it rolls into place, and a long journey passes everything on the way.

`engine.ts` draws. One renderer, one scene and one camera serve all cells. Scene time stops when the visitor pauses. Real time keeps running, so moving between stops still works.

`camera.ts` is told what to frame, not where to stand: how tall the artwork is and from which angle it is seen. The distance and the lens shift follow from the room the page leaves between its bars, so any window size composes itself.

`room.ts` draws the floor and walls as thin lines that slide with the platforms. `platform.ts` draws the platform, its dial and the contact shadows. Every material asks one shader function, `envAt` in `shared.ts`, whether its pixel is on the dark or the light side of the halftone front, so the whole picture turns over together. `veil.ts` blurs and dims the finished picture behind something that comes to the front, like the receipt.

### What the visitor can take hold of

`pointer.ts` gives every press one owner. It asks, in order: a letter, a nameplate, a part of the sculpture, and last the turntable. A press that hardly moves is a click. A press that moves belongs to its owner until it ends, even outside the window. On a touch screen a finger that sets off up or down turns the page. What can be picked up comes along with a finger that sets off sideways, or that has rested on it for 150 ms.

| | What it does | Where |
| --- | --- | --- |
| **Letters** | Tilt under the pointer and come upright again. Pressed and dragged, they come along; let go, they fall and stay where they land | `letters.ts`, `lean.ts`, `sheet.ts` |
| **Nameplates** | An icon and a name. They come out of the sculpture on arrival and go back into it on leaving. One can be dragged about and glides back | `labels.ts`, `label.ts`, `rows.ts` |
| **Turntable** | Sideways turns the sculpture as far as the visitor likes; with a mouse, up and down tips the view within limits. It runs on when let go, rests for 2.4 s and comes back to the front | `turn.ts` |
| **Parts** | Whatever a scene offers: a lens, a bell, a record | `scenes/*.ts` |

Everything the pointer can do with a sculpture is also an *action*, a plain HTML button that shows itself when a keyboard reaches it (`Artwork.tsx`). Where a sculpture can be looked at in several ways, like GreenShift's three categories, the ways are ordinary buttons among the words (`choices` in `stops.ts`, `choose` in the scene).

### Letters

A letter does two things that have nothing to do with each other.

**It tilts** (`lean.ts`). Only the letter under the pointer does, on the edge of its own foot, the way the pointer pushes it. It never leaves its spot. Letters that nobody touches do nothing at all.

**It can be picked up** (`sheet.ts`). A letter that is carried keeps its face to the viewer, so its motion has three parts: along the row, up and down, and round the axis that points out of the page. All of it happens in a sheet, an upright strip that follows the line the title stands on (`rail.ts`). In the sheet a letter is a convex shape with a mass. Shapes are told apart by their separating axes, touch in one or two points, and those push back with impulses that carry over from step to step, which is what lets a pile come to rest. The solver runs in steps of 1/240 s, so a fall is the same at any frame rate, and what nobody touches goes to sleep and costs nothing.

- **What is under the pointer** is found with the letter's real mesh first and its outline second, so the hole in an O still belongs to the O.
- **The ground** comes from `surround`: the platform, and beside it the floor of the room, but only on a side where the window shows enough of it for a letter to lie there. On the other sides the ground goes on at the platform's height and carries whatever lands there back inward. No letter can end up out of sight or lean on nothing.
- **They come home** when the visitor returns to the stop or presses "Reset letters", which shows itself while letters lie about.

`kern.ts` spaces the title. Each letter comes with its outline, measured when the models are packed, and neighbours move together by the empty room between them. `titles.ts` says which of three cuts a word is set in: a long word gets narrower letters, not smaller ones.

While developing, `/lab/letters?word=KARBON&theme=light` shows a title on a bare platform, with nothing on it that could hide a fault. No build contains that page.

## Scenes

A scene builds one sculpture. It extends `Sculpture` in `scenes/kit.ts`: `begin` when the visitor arrives, `tick` every frame, `shadows`, and lists of `parts` and `actions`. `scenes/types.ts` has the whole interface.

Two rules keep them dependable:

- **What a scene knows is kept apart from how it is drawn.** Anything that could disagree with itself has a file of its own, without three.js and with tests:

  | File | What it decides |
  | --- | --- |
  | `kal.line.ts` | Which piece is being inspected. One record, `active`, behind the camera, the scan, the dashboard, the flap, the bins and the count, so they can't tell different stories |
  | `greenshift.track.ts` | Where every wheel of the train is. A carriage is a distance along one closed line, and each of its bogies has its own |
  | `roblox.jump.ts`, `codeninjas.course.ts`, `chromaticity.run.ts` | One jump, one run of the course, the runner in the game |
  | `music.flight.ts` | The way a record takes out of the crate and back |

- **What moves by itself reads `this.t`.** That clock stands still for visitors who asked for less motion, so a breath, a boat or the ice stops without any scene having to think of it.

Numbers that a model and its scene share, like the size of a screen or the radius of a curve, stand in both files. The scene says which script has them.

## The page's own parts

| File | What it does |
| --- | --- |
| `Panel.tsx` | The words. The server renders the entry that was asked for, the others join once the page runs |
| `sync.ts` | Moves the words with their platform, colours the bars as the front passes, moves the mark on the timeline. It writes only to the elements that move: a property that others inherit costs more than drawing both scenes |
| `Timeline.tsx`, `TopBar.tsx` | Every section by name, two indexes, and the ways to reach John. On a phone: the section's name, its place, previous and next, and an index that opens |
| `Preview.tsx` | One card for every link with a `data-preview`; what it shows is in `src/content/previews.ts` |
| `CaseStudy.tsx`, `components/study` | Case studies slide over the stage. `Stage.makeRoom` moves the picture over and slows it down, and `resting` stops the drawing once it stands still. The page behind is `inert` |
| `Albums.tsx` | All albums, in a panel like the case studies |
| `Receipt.tsx`, `lib/receipt.ts` | The open receipt. The paper is on the stage, the real links lie exactly over its print |
| `Music.tsx`, `lib/shelf.ts` | The words beside the crate. Either side can pick an album, both follow |

Every case study has the same parts in the same order (`content/studies.ts`) and one figure. A figure either shows a real screen or runs the project's own rule: the jump in Chromaticity's is decided by the two versions of the code that the game had (`lib/study/jump.ts`).

A picture in a case study is only a picture. It has no link, no button and no larger version, and a test keeps it that way.

## The opening

The clock is `OPEN` in `stage.ts`. The stage fades up in 0.35 s, the crème brûlée puts itself together, the title stands up, and after 2.4 s everything is at rest. The camera, the platform and the room hold still all the while: a picture that moves as a whole looks like a page that scrolls.

It plays the first time a tab comes to `/`, and again when that page is reloaded. It doesn't play on other addresses, when going back, with reduced motion, in a paused tab, or with `?nointro`. While it runs, gestures are held back, and a name that is clicked is followed right after it. The words don't wait for it. If the scene or the letters are late, the clock waits for them, 3.5 s at most.

## Drawing

Four treatments, in `src/lib/stage/stipple/`. The [art direction](ART_DIRECTION.md) says when to use which.

- **Ink** (`ink.ts`, `grain.ts`): almost everything. Where light falls a surface is plain; where it turns away, dots gather, more and then larger, until the deepest shade is solid. The dots come from a small block of space filled with points that keep their distance. A surface cuts through that block wherever it is, so its dots belong to the object: they turn with it and never flicker.
- **Solid** (`materials.ts`): what is pressed or carries weight, like rubber, steel, buttons and nameplates.
- **Glass** (`glass.ts`): edges and reflections, with a drink and ice inside.
- **Pictures in their own colours** (`picture.ts`, `sleeve.ts`): screens, print, album covers. No dots, no theme and no filter.

`wire.ts` draws a mesh as lines of even width, for This Website. `sheet.ts` in this folder is a sheet of paper that bends.

`scenes/kit.ts` puts these on a model. Every part of a Blender model names its look (`LOOKS`), and `Kit.load` dresses it, so all machines, bowls and buildings belong to one world.

## Loading

As the page's first script runs, it asks for the stage's code and the models of the scene that is wanted first (`models.ts`). After that the stage builds one scene at a time, nearest first, and only while nothing moves. Every scene stays once it is built: memory levels off after the first round, and coming back is instant.

A scene that is built ahead is also handed to the graphics card ahead, a little per frame (`Stage.warm`): its pictures, its buffers, and a draw of each of its shapes into a single pixel. Without that its first appearance would stall.

Models are compressed twice, with meshopt and with gzip, because hosts compress text on the way and not `.glb` files. The server declares the gzip (`headers` in `next.config.mjs`), so the browser undoes it by itself; `assets.ts` does the rest, and all of it where a host drops that header.

### Resolution

`engine.ts` picks a tier once: touch screens and small machines get a lower pixel ratio and no antialiasing. After that `pace.ts` lowers the resolution only while that really makes frames quicker, and brings it back. A browser that caps itself (an iPhone saving power draws 30 frames a second) keeps its full sharpness.

## When something goes wrong

| Problem | What the visitor gets |
| --- | --- |
| No JavaScript | Every stop and case study as its own page, linked by the timeline |
| No WebGL 2, data saver, or the stage's code fails | Stills in place of the stage |
| 30 frames in a row that can't be drawn | The same |
| One model, a picture it needs or one of its shaders fails | That stop's still. The other stops keep their scenes |
| The browser takes the graphics context away | Stills after two seconds, the stage again if the context returns |
| The lettering won't load | The same page without the word on the platform; the heading beside it still names the stop |
| Reduced motion | Nothing travels: the picture fades out, changes and fades in. Scenes stand finished and nothing moves by itself, and everything can still be read, turned, picked up and opened |

## Where to adjust what

| To change | Look at |
| --- | --- |
| How long a journey takes | `journeyTime` in `travel.ts` |
| How far a partial scroll moves, how it follows and springs back | `GIVE`, `FOLLOW`, `RETURN` in `travel.ts` |
| How much scrolling makes a step | `NOTCH` in `gesture.ts`, and `quiet` and `minGap` in its constructor; a new swipe inside an old one: `FLOW` |
| How far a finger swipes for a step | `swipeStep` in `gesture.ts` |
| Drag sensitivity, spin, rest and return of the sculpture | `DRAG`, `FASTEST`, `REST`, `HOME` in `turn.ts`; how far a drag turns it: `turning` in `stage.ts` |
| Limits of the vertical tilt | `LOW`, `HIGH`, `GIVE` in `turn.ts` |
| How far a letter tilts, and how quickly it comes upright | `TURN`, `BACK`, `ROUND`, `THERE`, `HOME` in `lean.ts` |
| How letters fall, slide, bounce and spin | `GRAVITY`, `FRICTION`, `BOUNCE`, `FASTEST`, `SPINNIEST` in `sheet.ts` |
| Size, cut and spacing of a title | `titles.ts`; how much open shapes close up: `kern.ts` |
| How deep the letters are | `DEPTH` in `letters.ts` |
| How nameplates come, go and tilt | `OUT`, `AFTER`, `IN`, `TURNED`, `LEAN` in `labels.ts`; their size: `plateHeight` there |
| Where a stop's nameplates float | `spots` of the entry in `stops.ts` |
| When a press becomes a drag, or a rest lifts something | `SLOP_MOUSE`, `SLOP_TOUCH`, `LIFT` in `pointer.ts` |
| Camera angle, lens and height | `VIEW`, `VIEW_COMPACT` in `camera.ts`; one stop: `view()` of its scene |
| Size of the platform and its lettering | `WIDE`, `COMPACT` in `platform.ts` |
| The opening | `OPEN` and `HOLD` in `stage.ts`; what the dessert does in it: `scenes/dessert.ts` |
| Where the halftone front starts and ends | `FRONT_FROM`, `FRONT_TO` in `drive.ts` |
| Colours | `palette.ts` for the stage, the top of `globals.css` for the page |
| How china, metal, rubber and paper look | `INK`, `LOOKS` and `TONE` in `scenes/kit.ts` |
| Resolution per device | `TIERS` in `engine.ts` |
| Previews: how long before they appear | `WAIT`, `NEXT` in `Preview.tsx` |
| A scene's own timing and springs | the constants at the top of its file in `scenes/` |

## Models

`assets-src/blender/stage` holds one script per model. They share `kit.py`, which uses the same metres and axes as the scenes, so a number in one is the same number in the other. A script names each part, gives it a look and the point it turns about, and bakes ambient occlusion. **Part names are the contract** with the scene. `hit_*` parts are invisible and only catch the pointer.

`npm run models` packs every fresh `.glb` into the `.glb.gz` that is shipped, and refuses to write if a node moved. For the lettering it also measures each letter's outline and leaves out the letters no stop needs.

## Adding a scene

1. Add an entry to a stop in `src/content/stops.ts` with a new `SceneKey`, the word for the platform, its technologies and an `art` line that describes the picture.
2. Write a Blender script that starts from an existing one, export the model and run `npm run models`. Set the word in `titles.ts` and run `npm run models -- letters`.
3. List the model in `models.ts` and register the scene in `scenes/index.ts`.
4. Write `scenes/<key>.ts` by extending `Sculpture`. `guelph.ts` is a good one to read first. It has to look finished from its first frame, because visitors travelling past see it go by, and come to life in `begin`.
5. Give everything the pointer can do an `action` for the keyboard.
6. Turn it all the way round. The back is seen too.
7. Free every texture and geometry it makes in `dispose`.
8. Check it at 1440 × 900, 1024 × 768 and 390 × 844, with reduced motion, with `?nogl`, and as the neighbour of a long journey.
9. Run `npm run stills -- --only <key>` and `npm run cards -- --only <key>`, then `npm test`.

## Tests

`npm test` runs plain Node tests over everything that has no DOM: travel, gestures, the drive, the turntable, how letters tilt, fall and pile up, their spacing, the nameplates' rows, the grain, the logic of the scenes, resolution, the case studies, previews, albums, the receipt, the shipped models and the wording of the site.

In the browser, `window.__stage` is the running stage: `current`, `cells`, `actions`, `choose(id)`, `spin(v)`, and `engine` with `stats`, `paused` and `timeScale`. `?nointro`, `?nogl` and `?quality=low|medium|high` change how the page starts.
