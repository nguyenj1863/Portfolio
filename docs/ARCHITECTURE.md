# Architecture

How the site works, for whoever changes it next. Every file named here starts with a comment that goes further. To change how something feels, go to [Where to adjust what](#where-to-adjust-what).

## The page

There is one route, `src/app/[[...slug]]/page.tsx`, rendered ahead of time for every entry and case study in `src/content/stops.ts`. Each address arrives with its own words, title, description and link preview, and works without JavaScript.

In the browser, `src/components/site/Experience.tsx` takes over. It turns gestures into steps, changes the address with the History API and starts the stage. Moving between entries loads no page.

A small script in `layout.tsx` runs before the first paint and leaves its decisions on `<html>`, where the stylesheet and `Experience` read them:

| Attribute | Meaning |
| --- | --- |
| `data-theme` | `dark` or `light`: the current entry's colours |
| `data-gl` | `on` when the stage may run. `off` without WebGL 2, with data saver, with `?nogl`, or when the stage fails; stills take its place. Absent without JavaScript |
| `data-intro` | The opening will play: the first normal visit to `/` in this tab, or a reload of it |
| `data-paused` | The visitor paused the scenes in this tab |
| `data-stage` | `on` while the stage exists |

It also notes when the browser called back for its first frames (`window.__beats`): the browser's own pace, which [Resolution](#resolution) needs.

## One number

The site is one line of thirteen entries, grouped into eleven sections (Earlier Work holds three). Where the visitor is along that line is one number, `drive.row.x`: 0 is Home, 1 is Karbon Digital, 1.5 is half way between Karbon Digital and Kal-Polymers. The turning plate, the titles, the sculptures, the words, the colours and the mark on the timeline are all functions of it. Nothing about a transition is scheduled, which is why any of them can stop half way, turn round or go further.

- **`travel.ts`** moves `x`. A *journey* is a quintic from wherever `x` is now, at the speed and acceleration it has now, so a new journey replaces a running one without a jolt. One step is planned for 0.8 s and looks finished after 0.65, the whole line for 1.14 s. A *pull* moves the line by at most 0.17 of a step and springs back when it is let go.
- **`drive.ts`** adds the colours. Between two entries the room turns over with the plate, like the two sets on a theatre's revolve: the next entry's half opens like a fan round the plate's axis, runs through the gap between the two titles, and closes on the other side. A journey of more than three steps keeps the colours it left with until its last stretch, because passing every entry's own would flash. The file has no DOM and no WebGL, and both the page and the stage read it.
- **`gesture.ts`** decides what a wheel means. One notch of a mouse wheel (100 px) is a step, less is a pull. One swipe is one step however long its momentum lasts. A new swipe during the old one's momentum is recognised by the flow of events (pixels per millisecond over the last 48 ms) climbing out of its trough. A single event's size is never used for that, because a browser that misses a frame hands over several events as one. Words that don't fit scroll first (`wordsScroll`), and a new gesture at their end turns the page.

Each frame runs in this order (`src/lib/motion/ticker.ts`): the drive, then the page's own parts (`sync.ts`), then the stage.

## The stage

`stage.ts` owns one canvas for the whole visit, and in it one round plate that never leaves the middle of the window. For every entry it keeps a *cell*: a sculpture, a title of solid letters, and the labels that float round the sculpture. The titles stand on one circle, 150° apart. Travelling turns that circle: one title goes round to the left and sinks into the plate while the next rises out of it on the right. The sculptures turn along, and each is seen up to the edge between the two halves of the room. At speed the titles stand closer together, so that a long journey shows what it passes instead of a blur.

`engine.ts` draws. One renderer, one scene and one camera serve all cells. Scene time stops when the visitor pauses. Real time keeps running, so moving between entries still works.

`camera.ts` is told what to frame, not where to stand. The distance and the lens shift follow from the room the page leaves between its bars, so any window size composes itself. It looks straight ahead, so upright things stay upright and the lines of the room meet in the middle.

`room.ts` draws the floor, walls and ceiling as thin lines that never move. `platform.ts` draws the plate and the contact shadows on it. Every material asks one shader function, `envAt` in `shared.ts`, whether its pixel is in the dark or the light half of the room, so the whole picture turns over together. `veil.ts` blurs and dims the finished picture behind something that comes to the front, like the receipt.

### What the visitor can take hold of

`pointer.ts` gives every press one owner. It asks, in order: a letter, a label, a part of the sculpture, and last the turntable. A press that hardly moves is a click. A press that moves belongs to its owner until it ends, even outside the window. On a touch screen a finger that sets off up or down turns the page. What can be picked up comes along with a finger that sets off sideways, or that has rested on it for 150 ms.

| | What it does | Where |
| --- | --- | --- |
| **Letters** | Tilt under the pointer and come upright again. Pressed and dragged, they come along; let go, they fall and stay where they land | `letters.ts`, `lean.ts`, `sheet.ts` |
| **Labels** | An icon and a name. They come out of the sculpture on arrival and go back into it on leaving. Pressed, one turns green and stays green until it has settled at home again | `labels.ts`, `label.ts` |
| **Turntable** | Sideways turns the sculpture as far as the visitor likes; with a mouse, up and down tips the view within limits. It runs on when let go, rests for 2.4 s and comes back to the front | `turn.ts` |
| **Parts** | Whatever a scene offers: a sheet of paper, a windmill's blades, a record | `scenes/*.ts` |

Everything the pointer can do with a sculpture is also an *action*, a plain HTML button that shows itself when a keyboard reaches it (`Artwork.tsx`). Where a sculpture can be looked at in several ways, like GreenShift's three categories, the ways are ordinary buttons among the words (`choices` in `stops.ts`, `choose` in the scene).

`Hints.tsx` shows three small notes to a new visitor, one after the other: that the letters can be dragged, that the sculpture turns, and that there is more below. Each goes when the visitor has done what it says, and none comes back in the same tab.

### Letters

A letter does two things that have nothing to do with each other.

**It tilts** (`lean.ts`). Only the letter under the pointer does, on the edge of its own foot, the way the pointer pushes it. It never leaves its spot. Letters that nobody touches do nothing at all.

**It can be picked up** (`sheet.ts`). A letter that is carried keeps its face to the viewer, so its motion has three parts: along the title, up and down, and round the axis that points out of the page. All of it happens in a sheet, an upright strip that follows the line the title stands on (`rail.ts`). In the sheet a letter is a convex shape with a mass. Shapes are told apart by their separating axes, touch in one or two points, and those push back with impulses that carry over from step to step, which is what lets a pile come to rest. The solver runs in steps of 1/240 s, so a fall is the same at any frame rate, and what nobody touches goes to sleep and costs nothing.

- **What is under the pointer** is found with the letter's real mesh first and its outline second, so the hole in an O still belongs to the O.
- **They come home** when the visitor sets off for another entry, so a journey always turns a whole title, or presses "Reset letters", which shows itself while letters lie about.

`kern.ts` spaces the title. Each letter comes with its outline, measured when the models are packed, and neighbours move together by the empty room between them. `titles.ts` gives every title its own height and spacing, so employers keep their full names.

While developing, `/lab/letters?word=KARBON&theme=light` shows a title on a bare plate, with nothing on it that could hide a fault. No build contains that page.

### Labels

Each entry says where its labels float in a wide window (`spots` in `stops.ts`). In a narrower one they have to move. `outline.ts` keeps a coarse picture of every sculpture as it is seen from the front, and `labels.ts` moves each label to the nearest place that is clear of the sculpture, the other labels and the words. On a phone they stand in a row or two above the sculpture (`rows.ts`).

## Scenes

A scene builds one sculpture. It extends `Sculpture` in `scenes/kit.ts`: `begin` when the visitor arrives, `tick` every frame, `shadows`, and lists of `parts` and `actions`. `scenes/types.ts` has the whole interface.

Two rules keep them dependable:

- **What a scene knows is kept apart from how it is drawn.** Anything that could disagree with itself has a file of its own, without three.js and with tests:

  | File | What it decides |
  | --- | --- |
  | `home.feeding.ts`, `arm.reach.ts` | The way of the strawberry to the seal's mouth, and what the arm's six joints do for it. A test walks along and looks whether anything touches what it shouldn't |
  | `kal.line.ts` | Which piece is being looked at. One record behind the camera, the display, the arm and the count, so they can't tell different stories |
  | `greenshift.track.ts` | Where every wheel of the train is. A carriage is a distance along one closed line, and each of its bogies has its own |
  | `chromaticity.run.ts`, `chromaticity.player.ts` | The runner in the game, and the wire figure that jumps in front of its camera |
  | `roblox.wind.ts` | What the windmill's wind does to the island, its anchor and its player |
  | `guelph.call.ts`, `aasha.message.ts`, `codeninjas.fold.ts`, `website.stages.ts` | One thing that happens, as a function of the time since it began, so any moment of it can be shown directly |
  | `contact.offer.ts`, `contact.strip.ts` | How the arm holds out the receipt, and how paper bends |
  | `music.flight.ts`, `shelf.places.ts`, `shelf.spoon.ts` | The ways a record, the three stands and a spoon take without touching anything |

- **What moves by itself reads `this.t`.** That clock stands still for visitors who asked for less motion, so a breath, a train or a boat stops without any scene having to think of it.

Numbers that a model and its scene share, like the size of a screen or the radius of a curve, stand in both files. The scene says which script has them.

**The two Roblox islands are finished.** Their scene, models and materials (felt and paint, which nothing else uses) are to stay as they are. After a change to anything they share, compare both islands with pictures from before it.

## The page's own parts

| File | What it does |
| --- | --- |
| `Panel.tsx` | The words. The server renders the entry that was asked for, the others join once the page runs |
| `sync.ts` | Brings the words in and out, colours the bars as the room turns over, moves the mark on the timeline. It writes only to the elements that move: a property that others inherit costs more than drawing both scenes |
| `Timeline.tsx`, `TopBar.tsx` | Every section by name, two menus, and the ways to reach John. On a phone: the section's name, its place, previous and next, and an index that opens |
| `Preview.tsx`, `Cards.tsx` | One card for every link off the site that has a `data-preview`; what it shows is in `src/content/previews.ts`. It looks for the side of its link where it covers least |
| `CaseStudy.tsx`, `components/study` | Case studies slide over the stage. `Stage.makeRoom` moves the picture over and slows it down, and the drawing stops once it stands still. The page behind is `inert` |
| `Albums.tsx` | All albums, in a panel like the case studies |
| `Receipt.tsx`, `lib/receipt.ts` | The open receipt. The paper is on the stage, the real links lie exactly over its print |
| `Interests.tsx`, `lib/shelf.ts` | The words beside Off the Clock's three stands. Either side can pick one, both follow |

Every case study has the same parts in the same order (`content/studies.ts`) and one figure. A figure either shows a real screen or runs the project's own rule: the jump in Chromaticity's is decided by the two versions of the code that the game had (`lib/study/jump.ts`), and the ball in Behind the Site's is shaded by the stage's own dots.

A picture in a case study is only a picture. It has no link, no button and no larger version, and a test keeps it that way.

## The opening

The clock is `WHEN` in `opening.times.ts`. A silver dome stands on a white plate. A steel hand comes down, takes it by its knob and lifts it off the homepage's dessert. The lights go down, the title comes round to the front, and after two and a half seconds the visitor has the site. `opening.ts` adds only the dome, its shadow and the hand. Everything else is the site itself with the lights up, so there is nothing to cut to.

It plays the first time a tab comes to `/`, and again when that page is reloaded. It doesn't play on other addresses, when going back, with reduced motion, in a paused tab, or with `?nointro`. While it runs, gestures are held back, and a name that is clicked is followed right after it. If it hasn't begun 2.4 s after the page's first bytes, the page shows itself without it.

## Drawing

Most treatments are in `src/lib/stage/stipple/`. The [art direction](ART_DIRECTION.md) says when to use which.

- **Ink** (`ink.ts`, `grain.ts`): almost everything, including satin silver and porcelain. Where light falls a surface is plain; where it turns away, dots gather, more and then larger, until the deepest shade is solid. The dots come from a small block of space filled with points that keep their distance. A surface cuts through that block wherever it is, so its dots belong to the object: they turn with it and never flicker.
- **Solid** (`materials.ts`): what is pressed or carries weight, like rubber, buttons and labels.
- **Glass** (`glass.ts`): edges and reflections.
- **Pictures in their own colours** (`picture.ts`, `sleeve.ts`): screens, print, album covers. No dots, no theme and no filter.
- **Unfinished on purpose** (`draft.ts`, `wire.ts`): a sculpture as a line drawing or as its mesh, for Behind the Site.
- **Felt and paint** (`felt.ts`, `oil.ts`): the Roblox islands, one of which stands small at Off the Clock as well. Nothing else is made of them.

`scenes/kit.ts` puts these on a model. Every part of a Blender model names its look (`LOOKS`), and `Kit.load` dresses it, so all machines, bowls and buildings belong to one world.

## Loading

As the page's first script runs, it asks for the stage's code and the models of the scene that is wanted first (`models.ts`). After that the stage builds one scene at a time, nearest first, and only while nothing moves. A computer builds all of them. A small device builds two on either side of the visitor, and the others when somebody gets there (`ahead` in `engine.ts`). Every scene stays once it is built, so coming back is instant.

A scene that is built ahead is also handed to the graphics card ahead, a little per frame (`Stage.warm`): its pictures, its buffers, and a draw of each of its shapes into a single pixel. Without that its first appearance would stall.

Models are compressed twice, with meshopt and with gzip, because hosts compress text on the way and not `.glb` files. The server declares the gzip (`headers` in `next.config.mjs`), so the browser undoes it by itself; `assets.ts` does the rest, and all of it where a host drops that header.

### Resolution

`engine.ts` picks a tier once: touch screens and small machines get a lower pixel ratio and no antialiasing. After that `pace.ts` lowers the resolution only while that really makes frames quicker, and brings it back. A browser that caps itself (an iPhone saving power draws 30 frames a second) keeps its full sharpness.

## When something goes wrong

| Problem | What the visitor gets |
| --- | --- |
| No JavaScript | Every entry and case study as its own page, linked by the timeline |
| No WebGL 2, data saver, or the stage's code fails | Stills in place of the stage |
| 30 frames in a row that can't be drawn | The same |
| One model, a picture it needs or one of its shaders fails | That entry's still. The others keep their scenes |
| The browser takes the graphics context away | Stills after two seconds, the stage again if the context returns |
| The lettering won't load | The same page without the word on the plate; the heading beside it still names the entry |
| Reduced motion | Nothing travels: the picture fades out, changes and fades in. Scenes stand finished and nothing moves by itself, and everything can still be read, turned, picked up and opened |

## Where to adjust what

| To change | Look at |
| --- | --- |
| How long a journey takes | `journeyTime` in `travel.ts` |
| How far a partial scroll moves, how it follows and springs back | `GIVE`, `FOLLOW`, `RETURN` in `travel.ts` |
| How much scrolling makes a step | `NOTCH` in `gesture.ts`, and `quiet` and `minGap` in its constructor; a new swipe inside an old one: `FLOW` |
| How far a finger swipes for a step | `swipeStep` in `gesture.ts` |
| How far apart the titles stand on their circle, and how far the sculpture turns along | `STEP`, `TIGHT`, `ALONG` in `stage.ts` |
| When the room turns over, and when the words go and come | `FAN_FROM`, `WORDS_GONE`, `WORDS_THERE` in `drive.ts` |
| Drag sensitivity, spin, rest and return of the sculpture | `DRAG`, `FASTEST`, `REST`, `HOME` in `turn.ts` |
| Limits of the vertical tilt | `LOW`, `HIGH`, `GIVE` in `turn.ts` |
| How far a letter tilts, and how quickly it comes upright | `TURN`, `BACK`, `ROUND`, `THERE`, `HOME` in `lean.ts` |
| How letters fall, slide, bounce and spin | `GRAVITY`, `FRICTION`, `BOUNCE`, `FASTEST`, `SPINNIEST` in `sheet.ts` |
| Height, spacing and cut of a title | `titles.ts`; how much open shapes close up: `kern.ts` |
| How labels come, go, float and tilt | `OUT`, `AFTER`, `IN`, `TURNED`, `LEAN` in `labels.ts`; their size: `HIGH`, and `PLATE_COMPACT` on phones |
| The colour of a label in the hand | `TECH_ACTIVE` in `palette.ts`; how it comes and goes: `TURN_GREEN`, `TURN_BACK` in `labels.ts` |
| Where an entry's labels float | `spots` of the entry in `stops.ts` |
| When a press becomes a drag, or a rest lifts something | `SLOP_MOUSE`, `SLOP_TOUCH`, `LIFT` in `pointer.ts` |
| Camera angle, lens and height | `VIEW`, `VIEW_COMPACT` in `camera.ts`; one entry: `view()` of its scene |
| How wide the plate is in the window, and where it stands | `WIDE`, `FOOT` in `stage.ts`; on a portrait screen `WIDE_COMPACT`, and `--stage-share` in `globals.css` |
| The opening | `WHEN` in `opening.times.ts` |
| When the strawberry is fed, and how | `home.feeding.ts` |
| When the notes for new visitors come | `FIRST`, `PAUSE`, `PATIENCE`, `SCROLL` in `Hints.tsx` |
| Colours | `palette.ts` for the stage, the top of `globals.css` for the page |
| How china, metal, rubber and paper look | `INK`, `LOOKS` and `TONE` in `scenes/kit.ts` |
| Resolution per device, and how many scenes are built ahead | `TIERS` in `engine.ts` |
| Previews: how long before they appear | `WAIT`, `NEXT` in `Preview.tsx` |
| A scene's own timing and springs | the constants at the top of its file in `scenes/` |

## Models

`assets-src/blender/stage` holds one script per model. They share `kit.py`, which uses the same metres and axes as the scenes, so a number in one is the same number in the other. A script names each part, gives it a look and the point it turns about, and bakes ambient occlusion. **Part names are the contract** with the scene. `hit_*` parts are invisible and only catch the pointer.

`npm run models` packs every fresh `.glb` into the `.glb.gz` that is shipped, and refuses to write if a node moved. For the lettering it also measures each letter's outline and leaves out the letters no title needs.

## Adding a scene

1. Add an entry to a section in `src/content/stops.ts` with a new `SceneKey`, the word for the plate, its technologies and an `art` line that describes the picture.
2. Write a Blender script that starts from an existing one, export the model and run `npm run models`. Set the word in `titles.ts` and run `npm run models -- letters`.
3. List the model in `models.ts` and register the scene in `scenes/index.ts`.
4. Write `scenes/<key>.ts` by extending `Sculpture`. `guelph.ts` is a good one to read first. It has to look finished from its first frame, because visitors travelling past see it go by, and come to life in `begin`.
5. Give everything the pointer can do an `action` for the keyboard.
6. Turn it all the way round. The back is seen too.
7. Free every texture and geometry it makes in `dispose`.
8. Check it at 1440 × 900, 1024 × 768 and 390 × 844, with reduced motion, with `?nogl`, and as something a long journey passes.
9. Run `npm run stills -- --only <key>` and `npm run cards -- --only <key>`, then `npm test`.

## Tests

`npm test` runs plain Node tests over everything that has no DOM: travel, gestures, the drive, the turntable, how letters tilt, fall and pile up, their spacing, the labels' rows and free places, the grain, the opening's times, the logic of the scenes, resolution, the case studies, previews, albums, the receipt, the shipped models and the wording of the site.

In the browser, `window.__stage` is the running stage: `current`, `cells`, `actions`, `choose(id)`, `spin(v)`, and `engine` with `stats`, `paused` and `timeScale`. `?nointro`, `?nogl` and `?quality=low|medium|high` change how the page starts.
