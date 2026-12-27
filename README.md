# john-website

John Nguyen's portfolio: a small museum of odd machines. In the middle of the window stands one round plate, and on it one object at a time that shows what a job or a project was about. A machine reads documents and answers from them, a sorting line keeps its own score, a message crosses the country between a home and a clinic, a train runs round a small Toronto. Each can be turned all the way round, and the letters of every title can be picked up.

The words are plain, server-rendered HTML, and the site is complete without the 3D: where WebGL can't run, each entry shows a still of its scene.

## Quick start

Node 22.18 or newer. (Next alone runs on 20; the tests and the scripts read TypeScript directly.)

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm test             # travel, physics, gestures, the shipped models, the wording
npm run test:touch   # swipes, taps and drags in Chrome, with the site running (BASE=http://…)
npm run build        # production build
npm start            # serve the production build
```

No environment variables, keys or accounts are needed. No linter is configured: `npm run lint` only starts Next's set-up. While developing, Next's badge is off, but an error still shows itself in the lower left corner ("1 Issue").

## Getting around

One notch of the wheel, one swipe, an arrow key, Page Up or Down, or Space moves one step. A smaller movement only turns the plate a little and springs back. A click on a name in the timeline goes straight there, past everything on the way. Home and End go to the first and the last entry. Every entry and every case study has its own address, page title and link preview.

| Section | Address | On the plate |
| --- | --- | --- |
| 01 Home | `/` | A crème brûlée and a seal of whipped cream, whose helmet steers a robot arm that feeds it a strawberry |
| 02 Karbon Digital | `/karbon-digital` | A machine that reads documents and answers from them |
| 03 Kal-Polymers | `/kal-polymers` | A sorting line with a camera, an arm and its own dashboard |
| 04 Earlier Work | `/guelph` | A desktop computer with a hole in its screen: what doesn't work goes in, and comes out at the back put right |
| | `/code-ninjas` | A ninja folded from paper that was printed with a first program |
| | `/roblox` | Two floating islands from a game John began in 2017 |
| 05 Study Pet | `/study-pet` | A laptop with notes, and the pet that asks about them |
| 06 Aasha | `/aasha` | A phone, and on its glass a pregnant woman whose message reaches a clinic across the river |
| 07 Chromaticity | `/chromaticity` | A window into the game, the controller that was built for it, and a wire figure that runs, shoots and jumps |
| 08 GreenShift | `/greenshift` | Downtown Toronto, changed by green space, rent or development |
| 09 Behind the Site | `/behind-the-site` | The homepage's sculpture in the four stages of its making |
| 10 Off the Clock | `/off-the-clock` | A crate of records, a furious turtle that fishes marshmallows out of a latte, and a floating island with a plane round it, on a ring that turns to whichever is chosen; all forty albums are at `/off-the-clock/albums` |
| 11 Contact | `/contact` | What is left of the dessert, and a receipt that is the contact page |

Karbon Digital, Kal-Polymers, Study Pet, Aasha, Chromaticity and Behind the Site have a case study at `<address>/case-study`. The one behind Behind the Site is about the design of this site.

Flags for testing:

| Flag | Effect |
| --- | --- |
| `?nointro` | Skip the opening |
| `?nogl` | Don't start the stage: the HTML page with stills |
| `?quality=low\|medium\|high` | Force a rendering tier; normally the device decides |

## How it is built

Next.js 15 (App Router), React 19, TypeScript and three.js. The short version is below; [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the rest, with a table of [where to adjust what](docs/ARCHITECTURE.md#where-to-adjust-what).

- **One number moves everything.** Where the visitor is along the line of entries is one value. The plate, its titles, the sculptures, the words and the colours follow it, so any journey can stop half way, turn round or go further.
- **One stage for the whole visit.** A single canvas, one renderer and one camera sit behind the page. Nothing reloads between entries.
- **Letters are solid things.** One tilts when the pointer is on it and moves only when it is picked up. Let go, it falls, lands and stays there, worked out by a small physics engine written for this site.
- **Everything answers.** A sculpture turns a few degrees toward the pointer, ripples from the place where it is clicked, and can be turned all the way round and left that way. The technologies are small components that tip back when they are clicked. A thin ring shows once that the letters can be picked up; nothing says so in words.
- **Drawn like ink.** Surfaces are calm where light falls on them. Dots gather where they turn away from it, so the dots only ever say how much light there is.
- **It adapts.** The resolution drops only when fewer pixels really make frames quicker, and it comes back when it can. A phone builds only the scenes that are near.

More to read: the [art direction](docs/ART_DIRECTION.md), the [analysis of the reference](docs/REFERENCE.md), the [measurements](docs/PERFORMANCE.md) and [where the assets come from](docs/ASSETS.md).

## Where things are

```
src/app/                   the page (one catch-all route) and the script that runs before the first paint
src/content/               every word on the site: entries, case studies, previews, albums, the receipt
src/components/site/       the page: panels, bars, timeline, previews, receipt, and Experience, which runs it
src/components/study/      the case studies and their figures
src/lib/stage/             the stage: travel, gestures, letters, technology pieces, turntable, ripple, camera, engine
src/lib/stage/stipple/     how things are drawn: ink, solids, glass, pictures, lines
src/lib/stage/scenes/      one scene per entry, and the kit they share
src/lib/motion/            the shared animation loop and springs
assets-src/                the Blender scripts that build every model, the fonts they use, the original covers
scripts/                   packing models, fetching covers, photographing the site, preparing John's photo
public/models/stage/       the shipped models
tests/                     plain Node tests for everything that needs no browser
```

## Changing things

**Words.** Everything is in `src/content/`: the entries in `stops.ts`, the case studies in `studies.ts`. `npm test` guards the rules that matter: prototypes and projections are called that, no phone number, no résumé download, employers by their full names, no em dashes.

**A technology.** Add one line to `src/content/tech.tsx` with an icon component, then name it in the entry's `tech`. Six per entry at most.

**An album.** Add a line to `src/content/albums.json` with its title, artist, year and the id from its Spotify link, then run `npm run albums`. The script fetches the cover, picks the sleeve's colours and draws the two sheets the site uses. The eight with `"featured": true` stand in the crate. An album that isn't on Spotify can have a `cover` (an address or a local file) instead of an id.

**A link's preview.** `src/content/previews.ts`.

**The photo behind the LinkedIn link.** LinkedIn shows it to people, not to programs, so it has to be saved by hand once:

```bash
npm run photo -- path/to/the/photo.jpg
```

The script cuts a square from its middle, never stretches it, and leaves out everything else the file says. The card shows it from the next build on; until then it is as it was, without a picture.

**The ways to write an email.** `src/content/mail.ts`: one line per provider, shown on the back of the postcard. None of them sends anything, they open an empty message.

**A model.** The models come from scripts, so a change is an edit and a rebuild (Blender 5.2):

```bash
blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py
npm run models                        # packs every new .glb into the .glb.gz that is shipped
npm run stills -- --only karbon       # with the site running: the image shown without WebGL
npm run cards -- --only karbon        # and the picture for shared links
```

`stills` and `cards` photograph the running site with the installed Google Chrome. They expect `http://localhost:3000`; pass `--base <url>` for another address.

**The word on the plate.** Change `word` in `stops.ts`, give it a height and spacing in `src/lib/stage/titles.ts`, and run `npm run models -- letters`, which packs the letters the titles need. While developing, `/lab/letters?word=KARBON&theme=light` shows a title on a bare plate.

**A new entry.** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#adding-a-scene) walks through it.

## Accessibility and fallbacks

- **Text first.** Each entry is a heading, one or two sentences and a few short lines in plain HTML, with a line describing its artwork for screen readers. Without JavaScript every entry and case study still reads as its own page.
- **Keyboard and touch.** What the pointer can do with a sculpture is also a button that a keyboard reaches. Focus is always visible, and controls are at least 44 px high on touch screens.
- **Pause.** A button stops all scene motion for the rest of the visit. Moving between entries still works, and scenes arrive finished.
- **Reduced motion.** With the system setting on, the opening doesn't play, entries change with a short fade, and nothing moves by itself.
- **No WebGL, or data saver on.** Stills take the place of the stage and nothing 3D is downloaded.
- **When something fails.** A model that won't load shows that entry's still, and the others keep their scenes. [The full list](docs/ARCHITECTURE.md#when-something-goes-wrong).

Nothing plays sound, asks for the webcam or asks visitors to sign in.

## Where the parts come from

Models, scenes, shaders and illustrations were made for this site. The fonts are open source, the rents behind Toronto's blocks are the city's open data (Contains information licensed under the Open Government Licence – Toronto), and the album covers, logos and the pet's artwork belong to their owners. [docs/ASSETS.md](docs/ASSETS.md) has the whole list, and the notices are served with the site at `/licenses.txt`.
