# john-website

John Nguyen's portfolio: ten full-screen stops drawn in dots. Each job and project is a small three-dimensional illustration. An optometrist's machine learns to read invoices, a claw machine fishes out IT problems, a miniature Toronto turns green. Every one is a real 3D model, sampled into hundreds of thousands of points and lit by custom shaders, on one WebGL stage that lasts the whole visit.

The words are plain, server-rendered HTML, and the page is complete without the 3D: where WebGL can't run, each stop shows a still of its scene.

## Quick start

Node 22.18 or newer. (Next alone runs on 20; the tests and the image scripts read TypeScript directly.)

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm test             # content rules, scroll gestures, drawing resolution, the theme wave
npm run build        # production build
npm start            # serve the production build
```

Three environment variables, all optional, live in `.env.local` (ignored by git) and in the Vercel project settings. They stay on the server.

| Variable | Used by | Without it |
| --- | --- | --- |
| `LASTFM_API_KEY` | `/api/lastfm`: what John is listening to | Beyond Coding says Last.fm isn't answering and shows a favourite album instead |
| `EMAIL_USER`, `EMAIL_PASS` | `/api/send_recs`: the "recommend me something" form, sent through Gmail | The form answers that recommendations are switched off |

## Getting around

One gesture moves one stop: a wheel or trackpad swipe, an arrow key, Page Up or Down, Space, a touch swipe, or a click on the timeline. Home and End jump to the first and last stop. Every entry has its own address, page title and link preview.

| Stop | Address | On the plinth |
| --- | --- | --- |
| 01 Introduction | `/` | An iced matcha latte makes itself |
| 02 Karbon Digital | `/karbon` | A phoropter brings a scanned invoice into focus |
| 03 Kal-Polymers | `/kal-polymers` | A recycling line whose factory turns into a chart |
| 04 Earlier Experience | `/earlier/guelph` | A claw machine full of IT problems |
| | `/earlier/code-ninjas` | A small inventor against an infinite loop |
| | `/earlier/roblox` | A musical obstacle course under a giant cursor |
| 05 Desktop Study Pet | `/study-pet` | A textbook climbs into a computer and comes back as a quiz |
| 06 Aasha | `/aasha` | A text message crosses a gap in the internet |
| 07 Chromaticity | `/chromaticity` | A boss fight on a treadmill |
| 08 Other Creations | `/other/greenshift` | A miniature Toronto |
| | `/other/this-website` | The site takes itself apart |
| 09 Beyond Coding | `/beyond` | Records, a sketchbook and a bowl of matcha |
| 10 Contact | `/contact` | The same matcha, nearly finished |

Flags for testing:

| Flag | Effect |
| --- | --- |
| `?nointro` | Skip the opening |
| `?nogl` | Don't start the stage: the HTML page with stills |
| `?quality=low\|medium\|high` | Force a rendering tier; normally the device decides |

## How it is built

Next.js 15 (App Router), React 19, TypeScript and three.js. The short version is below; [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the rest.

- **One stage for the whole visit.** A single canvas, one renderer and one camera sit behind the page. Moving between stops changes what stands on the plinth; nothing reloads.
- **Real models, drawn as dots.** Models are built by Blender scripts, then sampled in web workers into evenly spread points. Light decides how many of those points show, so tone comes from density, as in ink stippling.
- **Changes never queue.** Each part of the stage moves toward a target every frame. A new request just moves the targets, so any change can be interrupted or reversed halfway.
- **Loaded as needed.** Each scene is its own bundle and model. The stage prepares the stops next to the current one and gives back the memory of the rest.
- **It adapts.** Three tiers set resolution, antialiasing and dot spacing. After that the resolution drops only when fewer pixels really make frames quicker, and it comes back when it can.

[docs/ART_DIRECTION.md](docs/ART_DIRECTION.md) explains the visual language and the idea behind each scene. [docs/PERFORMANCE.md](docs/PERFORMANCE.md) has the measurements.

## Where things are

```
src/app/                   the page (one catch-all route), the two API routes, /lab (development only)
src/components/site/       the HTML: panels, top bar, timeline, music, and Experience, which runs the stage
src/content/               every word on the site (stops.ts), site details, technology icons
src/lib/stage/             the stage: engine, camera, room, lettering, opening, gestures
src/lib/stage/stipple/     sampling, the dot shaders, liquids, streams and particles
src/lib/stage/scenes/      one file per scene
src/lib/motion/            the shared animation loop and springs
assets-src/blender/stage/  the Blender scripts that build every model
scripts/                   model compression, stills and link previews
public/models/stage/       the shipped models
tests/                     what the content must and must not say; how gestures become steps; when to draw
                           fewer pixels; when the theme wave arrives
```

## Changing things

**Words.** Everything is in `src/content/stops.ts`. `npm test` guards the rules that matter: prototypes and projections are called that, no phone number, no résumé download, ten stops in order.

**A technology.** Add one line to `src/content/tech.tsx` with a local image or an icon component.

**A new entry.** Add it to a stop in `stops.ts`, add its scene key to `SceneKey`, write `src/lib/stage/scenes/<key>.ts` and register it in `scenes/index.ts`. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#adding-a-scene) walks through it. Then render its still and link preview.

**A model.** The models come from scripts, so a change is an edit and a rebuild (Blender 5.2):

```bash
blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py -- \
  --out public/models/stage/karbon.glb
npm run models -- karbon              # compress it; running this twice is harmless
npm run stills -- --only karbon       # with the site running: the image shown without WebGL
npm run cards -- --only karbon        # and the picture for shared links
```

`stills` and `cards` photograph the running site with the installed Google Chrome. They expect `http://localhost:3000`; pass `--base <url>` for another address.

## Accessibility and fallbacks

- **Text first.** Each stop is a heading, a short summary and lists in plain HTML, with a line describing its artwork for screen readers. Without JavaScript every stop still reads as its own page.
- **Pause.** A button stops all scene motion for the rest of the visit. Moving between stops still works, and scenes arrive finished.
- **Reduced motion.** With the system setting on, the opening doesn't play, scenes stand finished, and stops change with a short fade.
- **No WebGL, or data saver on.** Stills take the place of the stage and nothing 3D is downloaded.
- **When something fails.** A model that won't load shows that stop's still. If the browser takes the graphics away, stills stand in until it gives them back. If a worker's script never arrives, the work happens on the main thread.
- **Keyboard and touch.** Everything is reachable by keyboard, with visible focus, and controls answer to about 44 px on touch screens.

Nothing plays sound, asks for the webcam or asks visitors to sign in.

## Where the parts come from

- **Models, scenes, shaders and illustrations** were made for this site. There are no third-party 3D models or textures.
- **Lettering on the plinth:** [Archivo Black](https://fonts.google.com/specimen/Archivo+Black), SIL Open Font License ([copy](assets-src/fonts/ArchivoBlack-OFL.txt)), turned into meshes.
- **Text:** [Archivo](https://fonts.google.com/specimen/Archivo) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono), both SIL Open Font License, served from this site.
- **Icons:** [Simple Icons](https://simpleicons.org) (CC0) and [Lucide](https://lucide.dev) (ISC) through react-icons, and a few images from the original site. Product names and logos belong to their owners and only say what a project was built with.
- **Album covers** in Beyond Coding are loaded from Wikimedia while the page runs and aren't stored here. They belong to their owners.
