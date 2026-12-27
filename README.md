<h1 align="center">John Nguyen · Portfolio</h1>

<p align="center">
  <a href="https://nguyenj1863s-projects.vercel.app/"><strong>Visit the portfolio ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://nguyenj1863s-projects.vercel.app/behind-the-site/case-study">Design case study</a> &nbsp; · &nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a>
</p>

[![John Nguyen’s portfolio. A seal made of whipped cream uses a robotic arm to pick up a strawberry.](public/images/cards/home.jpg)](https://nguyenj1863s-projects.vercel.app/)

I built a rotating display for my work. Each project gets one object, and each object has a job. The camera at Kal-Polymers inspects plastic. The phone in Aasha carries a message across a river. The seal on the homepage just wants a strawberry.

**Try it out.** Pick up a letter in my name and let go. Then give the scroll wheel a small nudge. The letters fall under gravity, but the whole display springs back into place.

## Three stops on the tour

| [Karbon Digital](https://nguyenj1863s-projects.vercel.app/karbon-digital) | [Chromaticity](https://nguyenj1863s-projects.vercel.app/chromaticity) | [GreenShift](https://nguyenj1863s-projects.vercel.app/greenshift) |
| :--- | :--- | :--- |
| [![A document reader with a raised invoice](public/images/stills/karbon-700.webp)](https://nguyenj1863s-projects.vercel.app/karbon-digital) | [![A runner, game screen and handheld controller](public/images/stills/chromaticity-700.webp)](https://nguyenj1863s-projects.vercel.app/chromaticity) | [![A miniature Toronto skyline on a turntable](public/images/stills/greenshift-700.webp)](https://nguyenj1863s-projects.vercel.app/greenshift) |
| Follow a document from scanned page to searchable evidence. | Run, jump and aim in a fitness game that pairs body movement with a controller. | Compare Toronto neighbourhoods to explore where development could pose less environmental risk. |

## How the stage works

**Next.js 15 · React 19 · TypeScript · Three.js · Blender**

- **One canvas, 13 scenes.** A single camera and renderer stay alive as you travel. One position value drives the plate, lettering, colour and text, so you can reverse a transition partway through.
- **Ink made of light.** The [stipple shaders](src/lib/stage/stipple/) place more dots where a surface turns away from the light. The shadows follow the geometry as it moves.
- **Letters with weight.** A small physics engine handles the title letters. Drop one and it lands where you left it.
- **A readable fallback.** Next.js renders the text on the server. Without WebGL, [the same tour](https://nguyenj1863s-projects.vercel.app/?nogl) uses stills captured from the actual scenes.

[Explore the rendering pipeline](docs/ARCHITECTURE.md) · [Performance measurements](docs/PERFORMANCE.md) · [Art direction](docs/ART_DIRECTION.md) · [Design references](docs/REFERENCE.md)

<details>
<summary><strong>All 11 sections, case studies and controls</strong></summary>

One notch of the wheel, one swipe, an arrow key, Page Up or Down, or Space moves one step. A smaller movement only turns the plate a little and springs back. A click on a name in the timeline goes straight there, past everything on the way. Home and End go to the first and the last entry. Every entry and every case study has its own address, page title and link preview.

| Section | Address | On the plate |
| --- | --- | --- |
| 01 Home | [/](https://nguyenj1863s-projects.vercel.app/) | A crème brûlée and a seal of whipped cream, whose helmet steers a robot arm that feeds it a strawberry |
| 02 Karbon Digital | [/karbon-digital](https://nguyenj1863s-projects.vercel.app/karbon-digital) | A machine that reads documents and answers from them |
| 03 Kal-Polymers | [/kal-polymers](https://nguyenj1863s-projects.vercel.app/kal-polymers) | A sorting line with a camera, an arm and its own dashboard |
| 04 Earlier Work | [/guelph](https://nguyenj1863s-projects.vercel.app/guelph) | A desktop computer with a hole in its screen: what doesn't work goes in, and comes out at the back put right |
| | [/code-ninjas](https://nguyenj1863s-projects.vercel.app/code-ninjas) | A ninja folded from paper that was printed with a first program |
| | [/roblox](https://nguyenj1863s-projects.vercel.app/roblox) | Two floating islands from a game John began in 2017 |
| 05 Study Pet | [/study-pet](https://nguyenj1863s-projects.vercel.app/study-pet) | A laptop with notes, and the pet that asks about them |
| 06 Aasha | [/aasha](https://nguyenj1863s-projects.vercel.app/aasha) | A phone, and on its glass a pregnant woman whose message reaches a clinic across the river |
| 07 Chromaticity | [/chromaticity](https://nguyenj1863s-projects.vercel.app/chromaticity) | A window into the game, the controller that was built for it, and a wire figure that runs, shoots and jumps |
| 08 GreenShift | [/greenshift](https://nguyenj1863s-projects.vercel.app/greenshift) | Downtown Toronto, changed by green space, rent or development |
| 09 Behind the Site | [/behind-the-site](https://nguyenj1863s-projects.vercel.app/behind-the-site) | The homepage's sculpture in the four stages of its making |
| 10 Off the Clock | [/off-the-clock](https://nguyenj1863s-projects.vercel.app/off-the-clock) | A crate of records, a furious turtle that fishes marshmallows out of a latte, and a floating island with a plane round it, on a ring that turns to whichever is chosen; all forty albums are at `/off-the-clock/albums` |
| 11 Contact | [/contact](https://nguyenj1863s-projects.vercel.app/contact) | What is left of the dessert, and a receipt that is the contact page |

Karbon Digital, Kal-Polymers, Study Pet, Aasha, Chromaticity and Behind the Site have a case study at `<address>/case-study`.

</details>

## Run locally

Use **Node.js 22.18 or newer** so the scripts and tests can read TypeScript directly. No API keys are required for local development.

```bash
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try [skipping the intro](http://localhost:3000/?nointro) or [viewing the stills](http://localhost:3000/?nogl).

<details>
<summary><strong>Tests, production build and rendering flags</strong></summary>

```bash
npm run typecheck
npm test
npm run test:touch   # Requires Chrome and a running site. Set BASE for another URL.
npm run build
npm start
```

| Flag | Effect |
| --- | --- |
| `?nointro` | Skip the opening |
| `?nogl` | Don't start the stage: the HTML page with stills |
| `?quality=low\|medium\|high` | Force a rendering tier; normally the device decides |

</details>

<details>
<summary><strong>Repository map and editing guide</strong></summary>

### Where things are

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

### Changing things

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

</details>

<details>
<summary><strong>Accessibility and fallbacks</strong></summary>

- **Text first.** Each entry is a heading, one or two sentences and a few short lines in plain HTML, with a line describing its artwork for screen readers. Without JavaScript every entry and case study still reads as its own page.
- **Keyboard and touch.** What the pointer can do with a sculpture is also a button that a keyboard reaches. Focus is always visible, and controls are at least 44 px high on touch screens.
- **Pause.** A button stops all scene motion for the rest of the visit. Moving between entries still works, and scenes arrive finished.
- **Reduced motion.** With the system setting on, the opening doesn't play, entries change with a short fade, and nothing moves by itself.
- **No WebGL, or data saver on.** Stills take the place of the stage and nothing 3D is downloaded.
- **When something fails.** A model that won't load shows that entry's still, and the others keep their scenes. [The full list](docs/ARCHITECTURE.md#when-something-goes-wrong).

Nothing plays sound, asks for the webcam or asks visitors to sign in.

</details>

## Assets and credits

Models, scenes, shaders and illustrations were made for this site. The fonts are open source, the rents behind Toronto's blocks are the city's open data (Contains information licensed under the Open Government Licence – Toronto), and the album covers, logos and the pet's artwork belong to their owners. [docs/ASSETS.md](docs/ASSETS.md) has the whole list, and the notices are served with the site at `/licenses.txt`.
