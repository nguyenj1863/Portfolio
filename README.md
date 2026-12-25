# john-website

John Nguyen's portfolio: ten stops in one long room. On each stands a small machine, desk or city that explains a job or a project, and nearly everything on it can be picked up, turned, thrown or switched on. A machine reads invoices, a stamp falls on help-desk tickets, Toronto rises out of a lake by its rents, and the letters of every name are loose.

The words are plain, server-rendered HTML, and the site is complete without the 3D: where WebGL can't run, each stop shows a still of its scene.

## Quick start

Node 22.18 or newer. (Next alone runs on 20; the tests and the scripts read TypeScript directly.)

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm test             # motion, physics, gestures, the case studies' rules, the shipped models, the wording
npm run build        # production build
npm start            # serve the production build
```

No environment variables, keys or accounts are needed. No linter is configured: `npm run lint` only starts Next's set-up.

## Getting around

One gesture moves one stop: a wheel or trackpad swipe, an arrow key, Page Up or Down, Space, a touch swipe, or a click on a name in the timeline. Less than that leans toward the next stop and springs back. Home and End go to the first and last one. Every entry and every case study has its own address, page title and link preview.

| Stop | Address | On the platform |
| --- | --- | --- |
| 01 Home | `/` | A matcha station: whisk it, pour it, or make a mess |
| 02 Karbon Digital | `/karbon` | A machine that reads documents and answers questions about them |
| 03 Kal-Polymers | `/kal-polymers` | A recycling line with a camera, an arm and a dashboard |
| 04 Earlier Work | `/earlier/guelph` | A help desk whose printer never stops |
| | `/earlier/code-ninjas` | A program to walk on, with one instruction missing |
| | `/earlier/roblox` | An obstacle course around a concert stage |
| 05 Study Pet | `/study-pet` | A desktop whose pet asks about what is open on it |
| 06 Aasha | `/aasha` | A text message on its way to a doctor's list |
| 07 Chromaticity | `/chromaticity` | A shooting gallery that gives a grey world its colours back |
| 08 More Projects | `/more/greenshift` | Toronto's 158 neighbourhoods as columns in a lake |
| | `/more/this-website` | One drawing, taken apart into its layers |
| 09 Music | `/music` | A crate of forty records to flip through |
| 10 Contact | `/contact` | A receipt that is the contact page |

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
- **Things have bodies.** Letters are rigid bodies with their own small physics solver, labels hang on springs, sculptures turn all the way round, and their parts do something.
- **Four ways to draw.** Solid, stippled in dots, transparent, and full colour for covers and screenshots, on models that Blender scripts build.
- **It adapts.** The device decides how fine the dots are. After that the resolution drops only when fewer pixels really make frames quicker, and it comes back when it can.

More to read: the [art direction](docs/ART_DIRECTION.md), the [analysis of the reference](docs/REFERENCE.md), the [measurements](docs/PERFORMANCE.md) and [where the assets come from](docs/ASSETS.md).

## Where things are

```
src/app/                   the page (one catch-all route) and the script that runs before the first paint
src/content/               every word on the site: stops.ts, the case studies, previews, albums
src/components/site/       the page: panels, bars, timeline, previews, receipt, and Experience, which runs it
src/components/study/      the figures inside the case studies
src/lib/stage/             the stage: travel, gestures, letters, labels, turntable, physics, camera, engine
src/lib/stage/stipple/     how things are drawn: dots, solids, glass, pictures, lines, particles
src/lib/stage/scenes/      one scene per entry, and the kit they share
src/lib/study/             the rules the case studies run
src/lib/motion/            the shared animation loop and springs
assets-src/                the Blender scripts that build every model, fonts, and the city's data
scripts/                   packing models, fetching covers, photographing the site
public/models/stage/       the shipped models
tests/                     plain Node tests for everything that needs no browser
```

## Changing things

**Words.** Everything is in `src/content/`. `npm test` guards the rules that matter: prototypes and projections are called that, no phone number, no résumé download, ten stops in order, no em dashes.

**A technology.** Add one line to `src/content/tech.tsx` with a local image or an icon component, then name it in the entry's `tech` with what it was used for.

**An album.** Add a line to `src/content/albums.json` with its title, artist, year and the id from its Spotify link, then run `npm run albums`. The script fetches the cover, picks the sleeve's colours and redraws the sheet the crate uses. An album that isn't on Spotify can have a `cover` (an address or a local file) instead of an id.

**A link's preview.** `src/content/previews.ts`. The Roblox game could use a real screenshot there (`roblox-game`).

**A model.** The models come from scripts, so a change is an edit and a rebuild (Blender 5.2):

```bash
blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py
npm run models                        # packs every new .glb into the .glb.gz that is shipped
npm run stills -- --only karbon       # with the site running: the image shown without WebGL
npm run cards -- --only karbon        # and the picture for shared links
```

`stills` and `cards` photograph the running site with the installed Google Chrome. They expect `http://localhost:3000`; pass `--base <url>` for another address.

**The word on a platform.** Change `word` in `stops.ts` and run `npm run models -- letters`, which packs the letters the stops need.

**A new entry.** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#adding-a-scene) walks through it.

## Accessibility and fallbacks

- **Text first.** Each stop is a heading, a short summary and lists in plain HTML, with a line describing its artwork for screen readers. Without JavaScript every stop and case study still reads as its own page.
- **Keyboard and touch.** Whatever the pointer can do with a sculpture is also a button that a keyboard reaches. The small keyboards at Guelph, Study Pet and Aasha take what you type on your own. Focus is always visible, and controls answer to about 44 px on touch screens.
- **Pause.** A button stops all scene motion for the rest of the visit. Moving between stops still works, and scenes arrive finished.
- **Reduced motion.** With the system setting on, the opening doesn't play, scenes stand finished, and stops change with a short fade.
- **No WebGL, or data saver on.** Stills take the place of the stage and nothing 3D is downloaded.
- **When something fails.** A model that won't load shows that stop's still, and the others keep their scenes. [The full list](docs/ARCHITECTURE.md#when-something-goes-wrong).

Nothing plays sound, asks for the webcam or asks visitors to sign in.

## Where the parts come from

Models, scenes, shaders and illustrations were made for this site. The fonts are open source, the rents behind Toronto's blocks are the city's open data (Contains information licensed under the Open Government Licence – Toronto), and the album covers, logos and the pet's artwork belong to their owners. [docs/ASSETS.md](docs/ASSETS.md) has the whole list.
