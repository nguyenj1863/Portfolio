# Art direction

What the site should look and feel like, and why. Read this before drawing something new for it.

## The idea

A row of small stages in one long room. On each stands a machine, a desk or a city that explains one job or project, and nearly everything on it can be picked up, turned, thrown or switched on. The words beside it say the same thing plainly, for whoever has twenty seconds.

What the site took from its reference, and what it didn't, is in [REFERENCE.md](REFERENCE.md).

## Rules

**1. Every scene has its own silhouette.** Squint at two scenes: if they could be the same one, change one of them. An arm over a conveyor, a printer that never stops, a round city in a lake, a crate of records.

**2. One stop, one idea.** The sculpture carries a fact from the page. The reader's rows and columns stay together because that is what raised the accuracy. The camera over the conveyor wears a strip of tape that says *prototype*, because that is what the sorting was.

**3. Something always answers.** A part that looks as if it could be used can be used, and it answers in the same frame. The pointer's tag says in a word or two what will happen.

**4. Things have weight.** They anticipate, overshoot a little and settle. Letters land, paper bends, ice clinks, a pile of tickets leans until it doesn't. Nothing slides at constant speed, and nothing floats without a reason.

**5. Green means "this is being acted on".** The light that reads, the frame around what doesn't belong, the message on its way. Matcha green belongs to matcha. Green is never the only signal: something also moves, is ticked or is labelled.

**6. Be quick.** One stop is under a second away. A first visit plays its story, a later one starts from the finished picture, and any of it can be interrupted.

**7. No game has to be played.** Everything that matters is written beside the sculpture. Left alone, the sculptures play by themselves.

**8. Respect the subject.** Humour is welcome at the expense of computers, never of patients, students or colleagues. Prototypes are called prototypes, and invented data looks invented.

**9. No mascot.** Nobody appears in more than one scene, and nobody stands in for John.

## Four treatments

| Treatment | For | Never for |
| --- | --- | --- |
| **Solid** | What carries weight or is pressed: letters, platforms, rubber, steel, buttons | Large bodies, which would turn heavy |
| **Dots** | Bodies and machinery, terrain, powder, the drink's ceramic | Anything meant to be read |
| **Transparent** | Glass, ice, lenses, the layers of This Website | |
| **Full colour, unfiltered** | Album covers, real screenshots, screens and print | A cover or a screenshot is never dotted, tinted or filtered |

Rules for the dots:

- Tone comes from how many dots show, never from grey dots.
- Dots stay put on their object and don't shimmer when it is still.
- Edges collect extra dots; hard-edged objects get a thin outline as well.
- A label, a number or a table is drawn crisply on top.

## Colour

| | Dark stops | Light stops |
| --- | --- | --- |
| Ground | `#0B0D0C` | `#F5F4EF` |
| Dots | `#F5F4EF` | `#1A1D1B` |
| Letters | `#F7F6F1` | `#121513` |
| Green, for what is being acted on | `#26D980` | `#0B8F55` |
| Matcha | `#91C96A` | `#77AE4F` |

Deep green (`#176B45`) is for green text on light pages. Stops alternate between dark and light, except where a stop has several entries, which share their ground.

Two stops add colours because colour is their subject: Chromaticity's crystals and landscape, and the album covers. The values live in `src/lib/stage/palette.ts` and at the top of `src/styles/globals.css`.

The room is thin lines on the ground colour, faint enough to lose against the artwork, and fainter still behind the words.

## Letters

Archivo Black, extruded and bevelled, loose on the front of the platform. White on dark, near black on light, lit so softly that a face keeps its colour. They are spaced by eye: an L and a Y move together, two straight stems don't.

They can always be read again a few seconds after someone has played with them. That matters more than any trick they do.

## Labels

A stop's technologies float around its sculpture as something that belongs there, never as generic tags. Each carries its icon and its name on both sides.

| Stop | Labels |
| --- | --- |
| Karbon Digital | Tabs of a document file |
| Kal-Polymers | Inspection tags on a cord |
| University of Guelph | Keycaps |
| Code Ninjas | Programming blocks |
| Roblox | Building bricks |
| Study Pet | Tabs of a desktop app |
| Aasha | Text message bubbles |
| Chromaticity | Arcade tokens |
| GreenShift | Street signs |
| This Website | Layers of a drawing |

A click shows what the technology was used for, and the part of the sculpture it belongs to answers. The page lists the same names as text.

## The stops

**01 Home: matcha in the making.** A whisk works in a ceramic bowl, the bowl pours over milk and ice, and then it all stays to be played with. Every click on the whisk adds speed. The tea draws itself into a whirlpool, and somebody who keeps at it gets matcha on the lettering. The tin dusts powder, the glass is stood on a label that says not to tap it, and the letters fall into the bowl if they are thrown there.

**02 Karbon Digital: a machine that reads.** A sheet leaves the pile, is pulled past a green light, and what the light finds pops up as cards. Ask it something and the claw takes the right card to the chute; the sentence that answers comes out with the marker already through it. The paper can be pulled by hand, the crank feeds it a page at a time, and it jams the way printers do. All documents are made up.

**03 Kal-Polymers: a recycling line that keeps its own score.** Plastic drops out of the hopper and rides past the camera into the crate. What isn't plastic gets a green frame, and the arm lifts it out. Each piece that lands drives the bars of the dashboard. Pieces can be thrown, dropped in the wrong bin and inspected, the belt has a lever, and the board steps through the lines.

**04 Earlier Work**
- **University of Guelph: a help desk whose printer never stops.** Tickets climb onto an easel, a stamp swings down like a mousetrap, and the pile leans further with every one until it falls over. A visitor can type a ticket, ring the bell, and turn it off and on again. The tickets are invented.
- **Code Ninjas: a program you can walk on, with one instruction missing.** Put `jump()` in the gap and the small block gets to the finish. `dance()` and `sleep()` are carried out just as faithfully. The whiteboard shows the program in the four languages of the lessons.
- **Roblox: an obstacle course around a concert stage.** A click is a jump. A miss takes the runner apart and puts it together at the last checkpoint, and every checkpoint wakes another part of the band. The figure and the band are this site's own.

**05 Study Pet: the pet lives on a desktop and asks about what is open on it.** A passage is marked, comes out of the screen as a card, and turns over into the app's real popup with a question. A right answer goes on the pile of things that are known, a wrong one goes back into the notes. The windows are the app's own, rendered from its code with sample notes.

**06 Aasha: a text message, from an ordinary phone to a doctor's list.** Answer the check-in with a key and the reply becomes a thing. It flies to the mast, rides down the wire and drops into the display, where a patient's tile moves to its new place. The message can be thrown at the mast or dropped into the slot by hand. Calm on purpose: no emergencies, no jokes, no names, and the data is made up.

**07 Chromaticity: a gallery that gives the world its colours back.** The landscape hangs there as grey dots until something hits it. Three crystals bring back the reds, the blues and the greens. In front runs what the webcam sees of a player: seventeen joints and the lines between them. The trophy says third, because it came third, and holds a card with the real game on it.

**08 More Projects**
- **GreenShift: Toronto as a floor that moves.** Its 158 neighbourhoods are columns in a lake, made from the city's own open data. A click lifts one and opens its card; three buttons in the water lift all of them by green space, rent or new development. There is a streetcar on its real route, a ferry, and a stadium whose roof opens.
- **This Website: one drawing, taken apart.** From the front a framed picture of the first scene. From the side six frames in a row, each holding one layer of how the browser draws it. Layers can be slid, taken out and lit from another side, and the lamp lights the whole stage.

**09 Music: a crate of records.** Forty albums that lean and flip like records do, each in its own colours. One is out: it can be turned over, its disc pulled out, or the whole thing put back. The crate and the stand are ink, so the covers are the only colour in the room.

**10 Contact: the end of the drink.** The glass from the first scene, nearly empty, beside a printer with a receipt hanging out of it. Tear it off and it comes to the front and is the contact page, with working links and an address that can be copied. It stays the same sheet of paper the whole time and goes back into the slot afterwards. The printer prints more until the roll runs out.

## Between the stops

Platforms come in along a curve, rolling as if they stood on one great carousel, and the letters and labels feel it. A long journey passes everything on the way. Where the theme changes, a front of halftone dots crosses the window with the platforms.

Some stops hand something to the next: the receipt from Home is the first page Karbon reads, a chart becomes a ticket, a ticket a page to study, a question a text message, the mast's signal a shot, and a record the coaster under the last matcha.

With reduced motion the picture fades, changes and returns.

## The opening

Lines draw the room, the platform comes up, the letters fall onto it, the station puts itself together, and the words and the navigation arrive while the ice is still settling. It takes about a second and a half, shows what the site is made of, and never stands in for a loading screen.
