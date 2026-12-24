# Art direction

What the site should look and feel like, and why. Read this before drawing something new for it.

## The idea

A collection of three-dimensional editorial illustrations. Each stop explains one job or project with one picture that has an idea in it, not a picture of a person at a computer. The picture should make someone pause to see what it is doing, and be understood within a few seconds.

There is no main character. Scenes that need someone get their own.

## Where it comes from

The brief for this version came with screen recordings of [andreysol.in](https://andreysol.in), Andrey Solin's portfolio, as the reference for how such a site can feel, and of this site's previous version, which the brief set out to replace. The recordings stay out of the repository.

From the reference, the brief asked for these qualities, and the site shares them openly:

- three-dimensional artwork drawn in dense dots;
- the name of each stop as solid letters standing on a round base;
- dark and light stops, changing over in a wave of halftone dots;
- technology names floating around the artwork;
- a timeline that shows every stop.

Everything else is this site's own: the subjects and their stories, every model, the code, the opening, the words and the green. No source, model, text or composition was copied. The live site was visited to see how it behaves; its scripts were not read.

The previous version put a DJ and a turntable in every scene. They looked alike, took long to get through, and the furniture upstaged the work. Hence the first rule below.

## Rules

**1. Every scene has its own silhouette.** Squint at two scenes: if they could be the same one, change one of them. A tall cabinet, a long low conveyor, a skyline, a glass.

**2. One picture, one idea.** The metaphor carries a fact from the page. The dial climbs from 60% to 85% because the accuracy did.

**3. Dots are the material, solids are the punctuation.** Objects are drawn in dots. Solid are the letters, the plinth, the technology objects, and whatever is green.

**4. Green means "this is being acted on".** The lens that fits, the block that causes the loop, the message on its way. At any moment a scene should be at least nine tenths grey. Green is never the only signal: something also moves, is ticked or is labelled.

**5. Things have weight.** They anticipate, overshoot a little and settle. Letters land; the claw swings; ice shifts. Nothing slides in at constant speed, and nothing floats for no reason.

**6. Be quick.** A change of stop takes under a second. A first visit plays the story; a return visit starts from the finished picture.

**7. Say less.** A title, a sentence, two or three facts. The picture says the rest.

**8. Respect the subject.** Humour is welcome at the expense of computers, never of patients, students or colleagues. Prototypes are called prototypes, and invented data looks invented.

## Colour

| | Dark stops | Light stops |
| --- | --- | --- |
| Ground | `#0C0F0D` | `#F3F4EF` |
| Dots and text | `#F3F4EF` | `#1B1E1C`, text `#0C0F0D` |
| Emerald | `#36E595` | `#00A86B`, as text `#00734A` |

Stops alternate between the two. The exceptions to grey and green are Chromaticity, whose shots and trophy are cyan, magenta, yellow and bronze because colour is its subject, and the album covers in Beyond Coding, printed in dots of their own colours. The values live in `src/lib/stage/palette.ts` and `src/styles/globals.css`.

## Dots

- Tone comes from how many dots show, never from grey dots.
- Dots stay put on their object. They don't shimmer when it is still.
- Edges collect extra dots; hard-edged objects may get a thin outline.
- Glass is empty in the middle and dense at the edges.
- Anything meant to be read (a label, a number, a table) is drawn crisply, not in dots.

## Type

Archivo for text, IBM Plex Mono for small labels, dates and controls. The words on the plinth are Archivo Black, extruded and bevelled, in a gentle arc along the front edge.

Each scene's technologies float around it as objects that belong there: bookmarks around the documents, luggage tags over the conveyor, keys around the help desk, speech bubbles around the messages. The page lists the same names as text.

## The scenes

**Introduction: the drink that makes itself.** A bamboo scoop taps powder into a bowl, a whisk froths it, ice drops into a glass, milk pours, and the bowl tips a thin green stream into it that marbles on the way down. It says who John is with something he makes every day, and it introduces the green.

**Karbon Digital: the optometrist.** A phoropter tries lenses on a blurred, scanned invoice. One lens reads the date wrong. The green one clicks into place, the page sharpens, the values lift off with dotted leads back to where they were read, and the gauge goes from 60% to 85%.

**Kal-Polymers: the recycling line.** Plastic rides a conveyor under an inspection camera. A steel nut gets a green box and a tag, *flagged for review*, and stays on the belt, because the inspection model was a prototype. At the end of the line nine factories, one for each production line, rise as the bars of a chart.

**University of Guelph: the help-desk claw machine.** A cabinet full of padlocks, Wi-Fi signals, password stars and cables. The claw fishes them out and each one leaves as a green tick. Now and then it drops one, or gets tangled.

**Code Ninjas: the infinite loop.** A small inventor wraps a green `while (true)` block round their program. It copies itself until they are buried. A hand comes out of the heap and pulls the block.

**Roblox: the level under construction.** A tiny player runs a course of speakers, piano keys and drums while a giant green cursor builds the platform they are about to miss, then changes the rules.

**Desktop Study Pet: the surprise quiz.** An open textbook's figures lift off the page into the computer. Later a quiz window jumps out from behind the monitor, the right key turns green, and the question folds into a flashcard. The owl on the monitor is an original character. The project's own nickname comes from a series that belongs to someone else, so it appears in the title and nowhere in the art.

**Aasha: the travelling message.** A text message reaches a cut in the internet line, waits, folds into a paper plane and glides over the gap by way of the cell tower. On the other side records, guidance and history come together in a health worker's list. Calm on purpose: no emergencies, no jokes, no names, no organisation's marks, and the data is invented.

**Chromaticity: the boss fight.** A runner on a treadmill jumps what the webcam sees coming and fires colours at a blocky opponent until it bursts. The trophy is bronze, because it came third.

**GreenShift: the city that breathes.** Buildings rise on a bare Toronto, traffic starts, a dotted grid sweeps over, and then trees spread from the water. It is an illustration: not to scale, no scores, no results claimed, and the streetcar has no operator's logo.

**This website: the teapot taken apart.** An editor types the real lines that make the picture. The teapot appears as a wireframe, then as bare dots, then lit; then all three stand side by side.

**Music: the crate.** Forty of John's favourite albums in a wooden crate, sorted by the colour of their covers. The covers are the only things on the stage that keep their colours and their detail: no dots, no filter. Everything around them is ink. One album is out and stands in a block of wood that says ON REPEAT; its colour tints the room by a percent or so.

**Contact: the end of the drink.** The glass from the first scene, nearly empty, with rings where the drink used to stand. A thermal printer beside it prints a receipt with John's name on it. Click it and it tears off, comes to the front and is the contact page: the email address can be copied (it gets stamped), and the names on it are links. It stays the same sheet of paper the whole time, and goes back into the slot afterwards. Its back has a thank-you on it, and the printer can be made to run out of paper.

## Moving between stops

The leaving scene scatters while the arriving one gathers, so there is always something to look at. The old word tips into the plinth and the new one climbs out. When the theme changes, a wave of halftone dots crosses from corner to corner and the page's own colours turn with it: upward from the words when going forward, back down when returning.

With reduced motion the picture simply fades, changes and returns.

## The opening

A knot of light folds and turns, draws a breath, falls into a single point, and bursts into the glass, the bowl and the whisk. The room opens around them, the name climbs up, the matcha pours, and the words arrive. The words are there after three seconds. It doesn't play again while the visitor moves around, and it never stands in for a loading screen.
