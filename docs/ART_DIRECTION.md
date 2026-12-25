# Art direction

What the site should look and feel like, and why. Read this before drawing something new for it.

## The idea

A row of sculptures in one long room. Each says what a job or a project was about before anybody has read a word, and answers when it is touched. The words beside it say the same thing plainly, for whoever has twenty seconds.

What the site took from its reference, and what it didn't, is in [REFERENCE.md](REFERENCE.md).

## Rules

**1. One stop, one object.** Each platform has one thing that is recognised across the room: a magnifying glass over a page, a controller, the CN Tower. Everything beside it is smaller and says less. If two scenes have the same silhouette, change one of them.

**2. The sculpture carries the fact.** The lens finds an answer in the middle of a bad scan because better reading is what raised the accuracy. The dashboard always names the piece that is under the camera. What a visitor sees has to be true to the project, and has to agree with itself.

**3. Taking away comes first.** Before something is added, look for what can go. No part is there because the space beside it was empty.

**4. It stands finished.** Every scene is composed for the moment when nothing happens. On the first visit it plays one short beat, a lens finding something or a ticket being stamped, and then it waits for the visitor. Later visits start from the finished picture.

**5. Motion is an answer.** Things move because somebody touched them, or because the visitor travels. What moves by itself is small and slow: a breath, a train on its line, a nameplate that floats.

**6. Things have weight.** Letters fall and stay where they land, paper bends without stretching, a stamp comes down like a hammer. Nothing slides at a constant speed that isn't on rails or on a belt.

**7. The site doesn't explain itself.** No hints, no tags at the pointer, no instructions. Something that can be used looks like it, and the cursor changes over it.

**8. No game has to be played.** Everything that matters is written beside the sculpture.

**9. Respect the subject.** Humour is welcome at the expense of computers, never of patients, students or colleagues. Prototypes are called prototypes, and invented data looks invented.

**10. No mascot.** Nobody stands in for John, and nobody walks through the site. The seal belongs to the dessert, the pet to its app.

## How things are drawn

| Treatment | For | Never for |
| --- | --- | --- |
| **Ink** | Almost everything | Anything meant to be read |
| **Solid** | What carries weight or is pressed: letters, nameplates, platforms, rubber, steel, buttons | Large bodies, which would turn heavy |
| **Glass** | The tumbler, ice, the lens | |
| **Full colour, unfiltered** | Album covers, real screenshots, screens and print | A cover or a screenshot is never dotted, tinted or filtered |

Rules for the ink:

- **Dots say how much light there is, and nothing else.** A surface in the light is plain. Dots gather where it turns away, then grow, until the deepest shade is solid black.
- Most of a sculpture is calm. If dots cover all of it evenly, the light is wrong, not the number of dots.
- Dark things are drawn the other way round: plain and dark, with light dots where they catch the light.
- A flat wall has one tone. Dots appear on it only near a corner or an edge that makes it darker.
- Dots stay put on their object. They turn with it and don't shimmer when it is still.
- A label, a number or a table is drawn crisply on top.

## Colour

Nine tenths of any picture is neutral: near black, off white, and a few greys between them. One green marks what has just happened, or where the visitor is. It is never the only signal: something also moves, is ticked or is named.

| | Dark stops | Light stops |
| --- | --- | --- |
| Ground | `#0B0D0C` | `#F4F3EF` |
| Letters and words | `#F7F7F3` | `#151715` |
| Green | `#65D994` | `#16834C` |

Things keep a colour of their own only where the colour says what they are: matcha (`#A9C981`), caramel, a strawberry, the trees of Toronto, the crystals in Chromaticity, album covers. In Music the room takes on a little of the record that is out.

The values live in `src/lib/stage/palette.ts` and at the top of `src/styles/globals.css`. Stops alternate between dark and light, and entries that share a stop share its ground.

The room is thin lines on the ground colour, faint enough to lose against the artwork, and fainter still behind the words.

## Letters

Archivo at its boldest, extruded and slightly bevelled, on an arc along the front of the platform. White on dark, near black on light, lit so softly that a face keeps its colour. The word is a caption for the sculpture and never competes with it: at most 34 centimetres high on a platform more than three metres wide.

A long word is set in a narrower cut, not in smaller letters, so all titles carry about the same weight and have air at both ends. The spacing is optical: an L and a Y move together, two straight stems don't.

One letter at a time tilts, the one under the pointer. A letter that is picked up is a solid thing with a weight, and it stays where it falls.

## Nameplates

The technologies behind a project are small plates with an icon and a name, at most six, the same at every stop. White on dark, near black on light, one-colour icons. They come out of the sculpture when the visitor arrives, float at a distance that leaves the silhouette free, and go back into it.

They say nothing more. What a technology was used for is in the case study.

## The stops

**01 Home.** A crème brûlée, with a small seal of whipped cream asleep on it, a strawberry, and an iced matcha. Tap the sugar and it cracks, which wakes the seal. The seal is what somebody should remember a day later, and its charm is in how little it does: it breathes, blinks and looks. The matcha stays in the background. It gives the site its green, and it comes back at the end.

**02 Karbon Digital.** A scanned page, larger than life, under an oversized magnifying glass. To the naked eye the page is a poor scan. Under the lens the same print is clear, and what answers a question is marked in green, with a line to the answer beside the page. The document is made up.

**03 Kal-Polymers.** A compact inspection line under one large dashboard. A piece rides to the camera, is looked at, and goes into the bin for plastic or the one for everything else. The dashboard says what the camera sees, always.

**04 Earlier Work.**
- *University of Guelph:* a bell, a printer and a stamp. Ring the bell, a ticket comes up, the stamp comes down on it, and it is resolved. The requests are made up.
- *Code Ninjas:* four blocks of code and the small computer that runs them. Each line is a part of the obstacle course on the screen. Pull one out and whoever runs the course falls where it was.
- *Roblox:* an obstacle course in the air, with one jump that has to be timed.

**05 Study Pet.** Notes are open on a laptop, and the pet has climbed out of the screen to ask about them. A right answer turns green. The pet is the app's own drawing and stays flat. It is never modelled.

**06 Aasha.** A phone with keys and a health worker's dashboard. Press an answer, and it goes over to the dashboard along a line of dots, where that patient's row changes. Calm on purpose: no emergencies, no jokes, no names.

**07 Chromaticity.** The controller that was built for the game, and a window into the game's real level. The controller aims where the visitor does and breaks the crystal. The small trophy says third, because it came third.

**08 GreenShift and This Website.**
- *GreenShift:* a small downtown Toronto with its tower, its stadium and its lake, and three ways of looking at it. Trees for green space, rising blocks for rent, cranes for development. A train runs round all of it and never notices.
- *This Website:* the homepage's sculpture with a gate across it. On one side it is a bare model, on the other the finished drawing.

**09 Music.** Eight records in a wooden crate, one of them out. The crate is ink, so the covers are the only colour in the room. All forty are in the gallery.

**10 Contact.** The end of the dessert: a ramekin that is nearly empty, the last of the matcha, and the seal beside a warm receipt printer. The receipt tears off, comes to the front and is the contact page, with working links and an address that can be copied.

## Between the stops

Platforms come in along a curve, rolling as if they stood on one great carousel. One stop takes two thirds of a second, and a long journey passes everything on the way. Where the ground changes from dark to light, a front of halftone dots crosses the window with the platforms.

With reduced motion the picture fades, changes and returns.

## The opening

The stage fades up, a spoonful of cream lands on the crème brûlée and sinks into the shape of a seal, the title stands up, and the seal opens its eyes. It takes less than two and a half seconds. The camera and the platform hold still: when a whole picture moves, it looks like a page that scrolls by itself.
