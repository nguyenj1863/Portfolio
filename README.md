# john-website

John Nguyen's portfolio: ten stops in one long room. On each stands one sculpture that shows what a job or a project was about. A magnifying glass finds an answer in a scanned page, a camera sorts plastic under a factory dashboard, a phone texts a health worker, a train runs round a small Toronto. Each can be turned all the way round, and the letters of every title can be picked up.

The words are plain, server-rendered HTML, and the site is complete without the 3D: where WebGL can't run, each stop shows a still of its scene.

## Quick start

Node 22.18 or newer. (Next alone runs on 20; the tests and the scripts read TypeScript directly.)

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm test             # travel, physics, gestures, the shipped models, the wording
npm run build        # production build
npm start            # serve the production build
```

No environment variables, keys or accounts are needed. No linter is configured: `npm run lint` only starts Next's set-up.

## Getting around

One notch of the wheel, one swipe, an arrow key, Page Up or Down, or Space moves one stop. A smaller movement only leans toward the next one and springs back. A click on a name in the timeline goes straight there. Left and right switch between the entries of a stop, Home and End go to the first and the last one. Every entry and every case study has its own address, page title and link preview.

| Stop | Address | On the platform |
| --- | --- | --- |
| 01 Home | `/` | A crème brûlée with a seal of whipped cream asleep on it, and an iced matcha |
| 02 Karbon Digital | `/karbon` | A scanned page, and a magnifying glass that finds what answers a question |
| 03 Kal-Polymers | `/kal-polymers` | An inspection line that sorts plastic, under its dashboard |
| 04 Earlier Work | `/earlier/guelph` | A help desk: a bell, a ticket printer and a stamp |
| | `/earlier/code-ninjas` | Four blocks of code that build the course on a small computer |
| | `/earlier/roblox` | An obstacle course in the air |
| 05 Study Pet | `/study-pet` | A laptop with notes, and the pet that asks about them |
| 06 Aasha | `/aasha` | A phone with keys, and a health worker's dashboard |
| 07 Chromaticity | `/chromaticity` | A window into the game, and the controller that was built for it |
| 08 GreenShift | `/more/greenshift` | Downtown Toronto, changed by green space, rent or development |
| | `/more/this-website` | The homepage's sculpture, half of it as a bare model |
| 09 Music | `/music` | Eight records in a crate; all forty albums are at `/music/albums` |
| 10 Contact | `/contact` | A receipt printer whose receipt is the contact page |

Karbon, Kal-Polymers, Study Pet, Aasha and Chromaticity have a case study at `<address>/case-study`.

Flags for testing:

| Flag | Effect |
| --- | --- |
| `?nointro` | Skip the opening |
| `?nogl` | Don't start the stage: the HTML page with stills |
| `?quality=low\|medium\|high` | Force a rendering tier; normally the device decides |

## How it is built

Next.js 15 (App Router), React 19, TypeScript and three.js. The short version is below; [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the rest, with a table of [where to adjust what](docs/ARCHITECTURE.md#where-to-adjust-what).

- **One number moves everything.** Where the visitor is along the row of stops is one value. Platforms, words, colours and camera follow it, so any journey can stop half way, turn round or go further.
- **One stage for the whole visit.** A single canvas, one renderer and one camera sit behind the page. Nothing reloads between stops.
- **Letters are solid things.** One tilts when the pointer is on it and moves only when it is picked up. Let go, it falls, lands and stays there, worked out by a small physics engine written for this site.
- **Drawn like ink.** Surfaces are calm where light falls on them. Dots gather where they turn away from it, so the dots only ever say how much light there is.
- **It adapts.** The resolution drops only when fewer pixels really make frames quicker, and it comes back when it can.

More to read: the [art direction](docs/ART_DIRECTION.md), the [analysis of the reference](docs/REFERENCE.md), the [measurements](docs/PERFORMANCE.md) and [where the assets come from](docs/ASSETS.md).

## Where things are

```
src/app/                   the page (one catch-all route) and the script that runs before the first paint
src/content/               every word on the site: stops, case studies, previews, albums, the receipt
src/components/site/       the page: panels, bars, timeline, previews, receipt, and Experience, which runs it
src/components/study/      the case studies and their figures
src/lib/stage/             the stage: travel, gestures, letters, labels, turntable, camera, engine
src/lib/stage/stipple/     how things are drawn: ink, solids, glass, pictures, lines
src/lib/stage/scenes/      one scene per entry, and the kit they share
src/lib/motion/            the shared animation loop and springs
assets-src/                the Blender scripts that build every model, the fonts they use, the original covers
scripts/                   packing models, fetching covers, photographing the site
public/models/stage/       the shipped models
tests/                     plain Node tests for everything that needs no browser
```

## Changing things

**Words.** Everything is in `src/content/`: the stops in `stops.ts`, the case studies in `studies.ts`. `npm test` guards the rules that matter: prototypes and projections are called that, no phone number, no résumé download, ten stops in order, no em dashes.

**A technology.** Add one line to `src/content/tech.tsx` with a local image or an icon component, then name it in the entry's `tech`. Six per entry at most.

**An album.** Add a line to `src/content/albums.json` with its title, artist, year and the id from its Spotify link, then run `npm run albums`. The script fetches the cover, picks the sleeve's colours and draws the two sheets the site uses. The eight with `"featured": true` stand in the crate. An album that isn't on Spotify can have a `cover` (an address or a local file) instead of an id.

**A link's preview.** `src/content/previews.ts`. The Roblox game could use a real screenshot there (`roblox-game`).

**A model.** The models come from scripts, so a change is an edit and a rebuild (Blender 5.2):

```bash
blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py
npm run models                        # packs every new .glb into the .glb.gz that is shipped
npm run stills -- --only karbon       # with the site running: the image shown without WebGL
npm run cards -- --only karbon        # and the picture for shared links
```

`stills` and `cards` photograph the running site with the installed Google Chrome. They expect `http://localhost:3000`; pass `--base <url>` for another address.

**The word on a platform.** Change `word` in `stops.ts`, give it a cut and a size in `src/lib/stage/titles.ts`, and run `npm run models -- letters`, which packs the letters the stops need. While developing, `/lab/letters?word=KARBON&theme=light` shows a title on a bare platform.

**A new entry.** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#adding-a-scene) walks through it.

## Accessibility and fallbacks

- **Text first.** Each stop is a heading, one sentence and a few short lines in plain HTML, with a line describing its artwork for screen readers. Without JavaScript every stop and case study still reads as its own page.
- **Keyboard and touch.** What the pointer can do with a sculpture is also a button that a keyboard reaches. Focus is always visible, and controls are at least 44 px high on touch screens.
- **Pause.** A button stops all scene motion for the rest of the visit. Moving between stops still works, and scenes arrive finished.
- **Reduced motion.** With the system setting on, the opening doesn't play, stops change with a short fade, and nothing moves by itself.
- **No WebGL, or data saver on.** Stills take the place of the stage and nothing 3D is downloaded.
- **When something fails.** A model that won't load shows that stop's still, and the others keep their scenes. [The full list](docs/ARCHITECTURE.md#when-something-goes-wrong).

Nothing plays sound, asks for the webcam or asks visitors to sign in.

## Where the parts come from

Models, scenes, shaders and illustrations were made for this site. The fonts are open source, the rents behind Toronto's blocks are the city's open data (Contains information licensed under the Open Government Licence – Toronto), and the album covers, logos and the pet's artwork belong to their owners. [docs/ASSETS.md](docs/ASSETS.md) has the whole list, and the notices are served with the site at `/licenses.txt`.
