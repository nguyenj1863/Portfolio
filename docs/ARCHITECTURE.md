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

`stage.ts` owns one canvas for the whole visit, and in it one round plate that never leaves the middle of the window. For every entry it keeps a *cell*: a sculpture, a title of solid letters, and the technology pieces that float round the sculpture. The titles stand on one circle, 150° apart. Travelling turns that circle: one title goes round to the left and sinks into the plate while the next rises out of it on the right. The sculptures turn along, and each is seen up to the edge between the two halves of the room. At speed the titles stand closer together, so that a long journey shows what it passes instead of a blur.

`engine.ts` draws. One renderer, one scene and one camera serve all cells. Scene time stops when the visitor pauses. Real time keeps running, so moving between entries still works.

`camera.ts` is told what to frame, not where to stand. The distance and the lens shift follow from the room the page leaves between its bars, so any window size composes itself. It looks straight ahead, so upright things stay upright and the lines of the room meet in the middle. The desserts are seen from further above than the rest (`RAISED`, and a scene's own `raised`), because what is good about them is on top. It never follows the pointer: the sculpture does.

`room.ts` draws the floor, walls and ceiling as thin lines that never move. `platform.ts` draws the plate and the contact shadows on it. Every material asks one shader function, `envAt` in `shared.ts`, whether its pixel is in the dark or the light half of the room, so the whole picture turns over together. `veil.ts` blurs and dims the finished picture behind something that comes to the front, like the receipt.

### What the visitor can take hold of

`pointer.ts` gives every press one owner. It asks, in order: a letter, a technology piece, a part of the sculpture, and last the turntable. A press that hardly moves is a click. A press that moves belongs to its owner until it ends, even outside the window. On a touch screen a finger that sets off up or down turns the page. A letter, a technology or anything else that can be picked up comes along instead, whichever way the finger goes, and the page keeps still. From there only a flick turns the page: straight, and over within 140 ms (`FLICK`). Recordings on an iPhone showed that every swipe from such a thing was that short and no drag was, and that a page which leans first and gives way later feels wrong. While the page is zoomed in, Safari reports a smaller window: ask `viewSize` in `lib/view.ts`. A thumb moves in an arc, so `touchKind` takes up and down after 9 px and sideways only after 18. A second finger zooms, and in a page that is zoomed in a finger moves the view.

| | What it does | Where |
| --- | --- | --- |
| **Letters** | Tilt under the pointer and come upright again. Pressed and dragged, they come along; let go, they fall and stay where they land | `letters.ts`, `lean.ts`, `sheet.ts` |
| **Technologies** | Small components with an icon and a name. A click tips one back until its contacts point at the viewer, and it returns the way it went; dragged, it comes along and glides home. It is green from the press until it has settled at home again | `labels.ts`, `label.ts`, `chip.ts`, `tip.ts` |
| **Parts** | Whatever a scene offers: a sheet of paper, a windmill's blades, a record | `scenes/*.ts` |
| **Ripple** | A click on the sculpture where it has nothing else to do sends a ripple through it, like a stone in water. It is gone within a second, and many clicks never add up | `ripple.ts`, `swell.ts`, `fine.ts` |
| **Turntable** | Sideways turns the sculpture as far as the visitor likes; with a mouse, up and down tips the view within limits. It runs on when let go, slows down and stays as it was left, until the visitor goes somewhere else | `turn.ts` |

Without any press the sculpture takes notice of the pointer: it turns a few degrees toward it, wherever in the window that is (`follow.ts`). While a hand is on something it holds still.

None of these ever writes where another one does. Each has a group of its own round the scene, and a scene only moves what is inside `scene.art`:

```
root         where the entry is on its journey (stage.ts)
  look       the attention it pays to the pointer (follow.ts)
    table    the angle the visitor has turned it to (turn.ts)
      scene.art
```

Everything the pointer can do with a sculpture is also an *action*, a plain HTML button that shows itself when a keyboard reaches it (`Artwork.tsx`). Where a sculpture can be looked at in several ways, like GreenShift's three categories, the ways are ordinary buttons among the words (`choices` in `stops.ts`, `choose` in the scene).

A new visitor is shown two things, each once per tab (`Hints.tsx`). The first is that the letters can be picked up, and it needs no words: when the homepage has shown what it shows by itself, a thin ring comes to the N of JOHN, closes, lifts it, holds it up for a moment, puts it back and fades (`guide.times.ts` has the way and the times, `guide.ts` does it with the real letter). It waits while somebody is using anything, and any press on the stage, a menu, a card, a panel or the way to another entry ends it at once. Somebody who has already moved a letter never sees it. The second is a small note that there is more below.

### Letters

A letter does two things that have nothing to do with each other.

**It tilts** (`lean.ts`). Only the letter under the pointer does, on the edge of its own foot, the way the pointer pushes it. It never leaves its spot. Letters that nobody touches do nothing at all.

**It can be picked up** (`sheet.ts`). A letter that is carried keeps its face to the viewer, so its motion has three parts: along the title, up and down, and round the axis that points out of the page. All of it happens in a sheet, an upright strip that follows the line the title stands on (`rail.ts`). In the sheet a letter is a convex shape with a mass. Shapes are told apart by their separating axes, touch in one or two points, and those push back with impulses that carry over from step to step, which is what lets a pile come to rest. The solver runs in steps of 1/240 s, so a fall is the same at any frame rate, and what nobody touches goes to sleep and costs nothing.

- **What is under the pointer** is found with the letter's real mesh first and its outline second, so the hole in an O still belongs to the O.
- **They come home** when the visitor sets off for another entry, so a journey always turns a whole title, or presses "Reset letters", which shows itself while letters lie about.

`kern.ts` spaces the title. Each letter comes with its outline, measured when the models are packed, and neighbours move together by the empty room between them. `titles.ts` gives every title its own height and spacing, so employers keep their full names.

While developing, `/lab/letters?word=KARBON&theme=light` shows a title on a bare plate, with nothing on it that could hide a fault. No build contains that page.

### Technologies

The technologies of an entry are small integrated circuits: a slim housing with bent contacts along both sides, all in one mesh (`chip.ts`), and an icon and a name printed on it (`label.ts`). They look the same everywhere and say nothing else.

**Where they are.** Each entry says where they float in a wide window (`spots` in `stops.ts`). In a narrower one they have to move. `outline.ts` keeps a coarse picture of every sculpture as it is seen from the front, `sweeps.ts` adds the places where something comes by later, and `labels.ts` moves each piece to the nearest place that is clear of the sculpture, the other pieces and the words. What is left between them they share out: every piece gets an area of its own (`areas.ts`), and goes round on a slow orbit inside it. So none ever reaches another one, however long somebody watches. On a phone they stand in a row or two above the sculpture (`rows.ts`).

**When they are green.** `TECH_ACTIVE` belongs to a piece that is pressed, held, turning or on its way home, and to no other. The colour runs along the housing instead of fading, because half way between white and green the name couldn't be read.

### The ripple

A click on the sculpture sends a ripple through it from the place that was touched. `ripple.ts` knows how far each one has run and how strongly it still pushes, `swell.ts` draws it.

It is one step after every material's own shader, added while that shader is built, and it does nothing while no ripple runs. How far it pushes a point depends only on where that point is in the room, so what touches keeps touching: nothing opens at an edge, and a print stays on its wall.

A flat wall has points only at its corners and couldn't bend. So while a ripple runs, surfaces are drawn with more triangles, none with a side longer than `fine` in `TIERS` (`engine.ts`). `fine.ts` works them out beforehand, for two milliseconds a frame, and they go to the graphics card in portions. A click that comes sooner waits for them a moment, and meanwhile they get whatever a frame has to spare. They are thrown away when the visitor leaves the entry. Two things keep out of this: a world of its own (`userData.apart`, the game behind Chromaticity's window), and drawn lines (`userData.strips`), which are thousands of small strips and move at both ends anyway.

A part with an action of its own does only that. `rings` on a part lets the ripple through as well. It is for parts whose answer is no more than a look, like the seal and the turtle.

## Scenes

A scene builds one sculpture. It extends `Sculpture` in `scenes/kit.ts`: `begin` when the visitor arrives, `tick` every frame, `shadows`, and lists of `parts` and `actions`. `scenes/types.ts` has the whole interface.

Two rules keep them dependable:

- **What a scene knows is kept apart from how it is drawn.** Anything that could disagree with itself has a file of its own, without three.js and with tests:

  | File | What it decides |
  | --- | --- |
  | `home.feeding.ts`, `arm.reach.ts` | The way of the strawberry to the seal's mouth, and what the arm's six joints do for it. A test walks along and looks whether anything touches what it shouldn't |
  | `kal.line.ts` | Which piece is being looked at. One record behind the camera, the display, the arm and the count, so they can't tell different stories |
  | `greenshift.track.ts` | Where every wheel of the train is. A carriage is a distance along one closed line, and each of its bogies has its own |
  | `chromaticity.run.ts`, `chromaticity.gait.ts`, `chromaticity.player.ts` | The run: one lap of the real level, told by the way that has been run and never by a clock, so that feet, shots and jumps always fit the ground. The runner in the game and the wire figure in front of its camera read the same lap |
  | `roblox.wind.ts` | What the windmill's wind does to the island, its anchor and its player |
  | `guelph.mend.ts`, `aasha.message.ts`, `codeninjas.fold.ts`, `website.stages.ts` | One thing that happens, as a function of the time since it began, so any moment of it can be shown directly |
  | `contact.offer.ts`, `contact.strip.ts` | How the arm holds out the receipt, and how paper bends |
  | `music.flight.ts` | The way a record takes out of the crate and back without touching the ones beside it |
  | `shelf.ring.ts` | Where Off the Clock's three displays stand for each choice, the way each of them takes when another one is chosen, and what happens when somebody changes their mind on the way. A test follows every turn and looks whether they touch each other or the lettering |
  | `shelf.fishing.ts` | One round of the turtle's fishing, as a function of time |
  | `shelf.flight.ts` | Where the plane flies: what it does next, how fast it is, and where its trail lies. A test flies it for minutes and measures how close it comes to the sails, the island and the anchor |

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
| `Postcard.tsx`, `content/mail.ts` | The card behind every link to the address. Pressed, it turns over, and the ways to write are on its back: Gmail, Outlook, the visitor's own mail app, or copying the address. Without JavaScript the link is a plain `mailto:` |
| `CaseStudy.tsx`, `components/study` | Case studies slide over the stage. `Stage.makeRoom` moves the picture over and slows it down, and the drawing stops once it stands still. The page behind is `inert` |
| `Albums.tsx` | All albums, in a panel like the case studies |
| `Receipt.tsx`, `lib/receipt.ts` | The open receipt. The paper is on the stage, the real links lie exactly over its print |
| `Interests.tsx`, `lib/shelf.ts` | The words beside what stands in front at Off the Clock. Either side can pick, both follow |
| `lib/analytics` | Microsoft Clarity, on the live address only. `events.ts` has every name that is ever sent, `attention.ts` decides what counts as seen or read, `clarity.ts` is the only file that talks to Clarity. The stage says what a hand has done through `onUse`; what moves by itself is never told. `?analytics=off` keeps a browser out of it, `=on` lets it back in |

The case studies of the projects have the same parts in the same order (`content/studies.ts`) and one figure. A figure either shows a real screen or runs the project's own rule: the jump in Chromaticity's is decided by the two versions of the code that the game had (`lib/study/jump.ts`), and the ball in Behind the Site's is shaded by the stage's own dots.

Behind the Site is a design case study and has parts of its own (`SITE` in `content/studies.ts`, `Site.tsx`): what the design is meant to do and why, its colours and where they are, and the versions before this one. What it claims about the site is held against the code by a test (`tests/study.test.mjs`), so change both. Its pictures in `public/images/studies` are photographs of the site itself.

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
- **Felt and paint** (`felt.ts`, `oil.ts`): the Roblox islands, and the smaller one of them at Off the Clock with its clouds and its plane. Nothing else is made of them.

`scenes/kit.ts` puts these on a model. Every part of a Blender model names its look (`LOOKS`), and `Kit.load` dresses it, so all machines, bowls and buildings belong to one world.

## Loading

As the page's first script runs, it asks for the stage's code and the models of the scene that is wanted first (`models.ts`). After that the stage builds one scene at a time, nearest first, and only while nothing moves: no journey, no hand on the turntable, no ring, no technology on its way. A build that is under way when something begins to move waits at its next break (`quiet` in `stage.ts`: before a model is dressed, before its shaders and before its outline). The scene that somebody has arrived at waits for nothing, and neither does the one that is under way before it. Every device builds all of them, about 2.8 MB of models: the neighbours first, then Contact, which people jump to from anywhere, then the rest (`enqueue`). Every scene stays once it is built, so coming back is instant.

On a phone the shaders are built one after another, a few milliseconds a frame (`precompile` in `engine.ts`). An iPhone says that it can build them in parallel, but twenty at once stopped its picture for 0.8 s. A scene that somebody waits for also gets its pictures and surfaces drawn a few per frame before it shows (`piecemeal`). A recording of the final version still has one frame of 1.2 s on an iPhone, some eight seconds after the page opened, while scenes are being built; the version before had one as well.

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
| How far a finger swipes for a step, and what counts as a flick | `REACH`, `FLICK` in `gesture.ts` |
| When a finger is taken to go sideways | `SIDEWAYS` in `gesture.ts` |
| How far apart the titles stand on their circle, and how far the sculpture turns along | `STEP`, `TIGHT`, `ALONG` in `stage.ts` |
| When the room turns over, and when the words go and come | `FAN_FROM`, `WORDS_GONE`, `WORDS_THERE` in `drive.ts` |
| How far the sculpture runs on after a drag | `DRAG`, `FASTEST` in `turn.ts` |
| Limits of the vertical tilt | `LOW`, `HIGH`, `GIVE` in `turn.ts` |
| How far it turns toward the pointer, and how soon | `SIDE`, `LEAN`, `READING`, `QUICK`, `SLOW` in `follow.ts` |
| How a ripple runs, how wide it is and how far it pushes | `SPEED`, `WIDE`, `PUSH`, `RISES`, `LEFT` in `ripple.ts`; how much light it catches: `RELIEF` in `swell.ts` |
| Which parts let the ripple through besides their own answer | `rings` of the part (`scenes/types.ts`) |
| How far a letter tilts, and how quickly it comes upright | `TURN`, `BACK`, `ROUND`, `THERE`, `HOME` in `lean.ts` |
| How letters fall, slide, bounce and spin | `GRAVITY`, `FRICTION`, `BOUNCE`, `FASTEST`, `SPINNIEST` in `sheet.ts` |
| Height, spacing and cut of a title | `titles.ts`; how much open shapes close up: `kern.ts` |
| How the technology pieces come, go, float and tilt | `OUT`, `AFTER`, `IN`, `ROAM`, `SWAY`, `TURNED`, `LEAN` in `labels.ts`; their size: `plateHeight`, and `PLATE_COMPACT` on phones |
| How one tips after a click | `BACK`, `LEANS`, `LARGER`, `GOES`, `COMES` in `tip.ts` |
| Their colour in the hand | `TECH_ACTIVE` in `palette.ts`; how it comes and goes: `TURN_GREEN`, `TURN_BACK` in `labels.ts` |
| Their shape | `CHIP`, `LEG` in `chip.ts` |
| Where an entry's pieces float | `spots` of the entry in `stops.ts`; places to keep free for something that comes by: `sweeps.ts` |
| When a press becomes a drag, or a rest lifts something | `SLOP_MOUSE`, `SLOP_TOUCH`, `LIFT`, `FLICK` in `pointer.ts` |
| Camera angle, lens and height | `VIEW`, `VIEW_COMPACT` in `camera.ts`; one entry from further above: `RAISED`, or `raised` of its scene |
| How wide the plate is in the window, and where it stands | `WIDE`, `FOOT` in `stage.ts`; on a portrait screen `WIDE_COMPACT`, and `--stage-share` in `globals.css` |
| The opening | `WHEN` in `opening.times.ts` |
| When the strawberry is fed, and how | `home.feeding.ts`; the seal's face while it concentrates: `seal.ts` |
| The ring that shows what the letters can do | `GUIDE` in `guide.times.ts`; which letter, and how long it waits for a quiet moment: `SHOWN`, `CALM` in `stage.ts` |
| When the note about scrolling comes | `SCROLL` in `Hints.tsx` |
| How fast the frame runs over Behind the Site | `PASS`, `ASKED`, `LOOKED` in `website.stages.ts` |
| The receipt's lines, price and discount | `PRICE`, `LINES` in `src/content/receipt.ts` |
| The ways to write an email | `WAYS` in `src/content/mail.ts` |
| Colours | `palette.ts` for the stage, the top of `globals.css` for the page |
| Typefaces | `layout.tsx`; what stands in for them until they are there: the top of `globals.css` |
| Sizes of the type | `--label`, `--small`, `.title`, `.display`, `.lead` and `.points` in `globals.css`; case studies: `study.css` |
| How china, metal, rubber and paper look | `INK`, `LOOKS` and `TONE` in `scenes/kit.ts` |
| Resolution per device, and how many scenes are built ahead | `TIERS` in `engine.ts` |
| Previews: how long before they appear | `WAIT`, `NEXT` in `Preview.tsx` |
| Where Off the Clock's displays stand, how large, and how long the ring takes to turn | `STANDS`, `NARROW`, `WAY`, `TURNS` in `shelf.ring.ts` |
| How the turtle fishes | the tracks at the top of `shelf.fishing.ts`: `LEANS`, `TALL`, `KICKS`, `MOODS` and the others |
| What the plane does, how fast it is and how often, and its trail | `FIGURES`, `TURNS`, `SPEED`, `PACE`, `SMOKE` in `shelf.flight.ts` |
| A scene's own timing and springs | the constants at the top of its file in `scenes/` |

## Models

`assets-src/blender/stage` holds one script per model. They share `kit.py`, which uses the same metres and axes as the scenes, so a number in one is the same number in the other. A script names each part, gives it a look and the point it turns about, and bakes ambient occlusion. **Part names are the contract** with the scene. `hit_*` parts are invisible and only catch the pointer.

`npm run models` packs every fresh `.glb` into the `.glb.gz` that is shipped, and refuses to write if a node moved. For the lettering it also measures each letter's outline and leaves out the letters no title needs.

## Adding a scene

1. Add an entry to a section in `src/content/stops.ts` with a new `SceneKey`, the word for the plate, its technologies and an `art` line that describes the picture.
2. Write a Blender script that starts from an existing one, export the model and run `npm run models`. Set the word in `titles.ts` and run `npm run models -- letters`.
3. List the model in `models.ts` and register the scene in `scenes/index.ts`.
4. Write `scenes/<key>.ts` by extending `Sculpture`. `guelph.ts` is a good one to read first. It has to look finished from its first frame, because visitors travelling past see it go by, and come to life in `begin`.
5. Give everything the pointer can do an `action` for the keyboard. Say in `sweeps.ts` if parts of it move to where nothing is at first.
6. Turn it all the way round. The back is seen too.
7. Free every texture and geometry it makes in `dispose`.
8. Check it at 1440 × 900, 1024 × 768 and 390 × 844, with reduced motion, with `?nogl`, and as something a long journey passes.
9. Run `npm run stills -- --only <key>` and `npm run cards -- --only <key>`, then `npm test`.

## Tests

`npm test` runs plain Node tests over everything that has no DOM: travel, gestures, the drive, the turntable, attention, the ripple a click sends and the finer surfaces it needs, how a technology tips, how letters tilt, fall and pile up, their spacing, the ring that lifts one, the rows, areas and free places of the technology pieces, the grain, the opening's times, the logic of the scenes, resolution, the case studies, previews, the email address and its links, albums, the receipt, the shipped models and the wording of the site.

In the browser, `window.__stage` is the running stage: `current`, `cells`, `actions`, `choose(id)`, `spin(v)`, and `engine` with `stats`, `paused` and `timeScale`. `?nointro`, `?nogl` and `?quality=low|medium|high` change how the page starts.
