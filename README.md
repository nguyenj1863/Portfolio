# john-website

John Nguyen's portfolio, built as a small 3D record-player studio. A character stands behind an oversized turntable. Every section of the site is a track on the record, and every job and project gets its own short animated scene on the deck.

All the content is plain, semantic HTML in reading order. The WebGL studio behind it only illustrates, and the page is complete without it. Without WebGL, with save-data on, or with `?nogl`, each chapter shows a still of its scene instead. Visitors who want only the facts can open `/overview`, one quiet page with everything on it.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm run build        # production build
npm start            # serve the production build
```

The server-side environment variables live in `.env.local` (ignored by git) and in the Vercel project settings. They are never sent to the browser.

| Variable | Used by | Without it |
| --- | --- | --- |
| `LASTFM_API_KEY` | `/api/lastfm`: the "now spinning" track and the week's top artists | The music section says it can't reach Last.fm. The favourite albums still show. |
| `EMAIL_USER`, `EMAIL_PASS` | `/api/send_recs`: the album recommendation form, sent through Gmail | The form answers that recommendations are switched off. |

### URL flags

| Flag | Effect |
| --- | --- |
| `?nointro` | Skip the opening sequence. |
| `?intro` | Play the opening sequence even where it normally wouldn't: a deep link, a second visit in the same session, or reduced motion. |
| `?nogl` | Don't start the studio. You get the HTML page with a still of each scene. |
| `?quality=low\|medium\|high` | Force a rendering tier. Normally the tier is picked from the device. |

In development, `window.__studio` exposes the running studio (engine, current chapter, stats) for debugging and for the stills script. It doesn't exist in production builds.

## How it is built

This is the short version. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the details.

- **One canvas for the whole visit.** A single fixed WebGL 2 canvas sits behind the page. The renderer, the room, the character and the turntable persist for the whole visit, and chapters only change what stands on the deck.
- **Native scroll drives the story.** The director watches which `[data-chapter]` block crosses the middle of the viewport and tells the studio. Nothing hijacks or traps scrolling. The bottom bar's tracks are ordinary links to anchors, so every section has a direct URL.
- **Chapters are data plus a scene.** `src/lib/studio/chapters.ts` says how each chapter is framed, whether it is light or dark, and what the deck and record label say. `src/lib/studio/scenes/` holds each chapter's set and behaviour. Sets are built in code from a small kit of parts.
- **Every chapter change is short and interruptible.** By default a halftone wipe spreads out from the record. A page from the tracklist flies past the lens when you cross between the experience and project sides, and a record sleeve slides across between projects. Scrolling on mid-transition retargets it instead of queueing another.
- **The character** is a skinned glTF model. Layers drive him: stance, procedural life, authored clips, attention and face. The rig has two-bone IK and spring bones, and expressions are morph targets on separate face meshes.
- **The look** comes from a custom toon shader. It uses real key-light shadows and baked ambient occlusion, stepped into three tones with a halftone terminator, plus inked outline hulls. Selective colour keeps the scenes almost entirely monochrome: orange marks only what is being acted on.
- **No stalls.** Every shader is compiled off the main thread before its first draw, and the next chapters' sets are built while the visitor reads. Neither the models arriving nor a first chapter change freezes the page.
- **It scales down.** Three tiers set the resolution cap, the shadow size and antialiasing, and the low tier also loads a lighter character. Resolution then adapts to the measured frame time.

[docs/PERFORMANCE.md](docs/PERFORMANCE.md) has the measurements. [docs/ART_DIRECTION.md](docs/ART_DIRECTION.md) covers the research, the visual rules and every scene's concept.

## Repository layout

```
src/app/                    routes: / (the studio), /overview, /work/[slug] (case studies) and the API routes
src/components/home/        the homepage's HTML: intro panel, experience and project entries, album shelf
src/components/studio/      StudioProvider (canvas, loading, intro), Director (scroll), Chrome (header, nav), Still
src/content/                all copy and data: site text, experience, projects, skills, technology icons, themes
src/lib/studio/             the studio: engine, camera, room, materials, actor and rig, deck, lettering, cable,
                            transitions, intro
src/lib/studio/scenes/      one file per chapter, plus the set base they share
src/lib/motion/             the shared animation-frame ticker, closed-form springs, the reduced-motion hook
assets-src/blender/studio/  Blender scripts (and .blend files) that build the character, the deck and the lettering
scripts/                    optimize-models.mjs (npm run models), render-stills.mjs (npm run stills)
public/models/studio/       the shipped models
public/images/stills/       the stills shown without WebGL
docs/                       architecture, art direction, performance
```

The top-level files in `assets-src/blender/` and `npm run posters` (`scripts/make-posters.mjs`) belong to the previous version of the site and are no longer used.

## Changing content

- **Words:** `src/content/site.ts` (intro, nav tracks, about, contact), `experience.ts`, `projects.ts` and `skills.ts`. Use real links only, and never invent a feature or a number.
- **Technology icons:** `src/content/tech.tsx`, one line per technology, with a local image or a react-icons component. Every technology an entry lists must have an icon.
- **A new project:** add an entry to `PROJECTS`. It needs a `chapter`, `track`, links, a one-line `scene` description (read by screen readers and shown without WebGL), media and a case study. Give it a chapter with a scene (see "Adding a chapter" in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)). Put its screenshots in `public/images/projects/<slug>/`, with synthetic data only. Then render its still.

## Rebuilding the 3D assets

The character, the turntable and the lettering are built procedurally by Blender scripts (Blender 5.2, run headless). Material and node names are the contract with the runtime. Each script's docstring lists its contract.

```bash
blender --background --factory-startup --python assets-src/blender/studio/build_character.py -- \
  --out public/models/studio/john.glb --blend assets-src/blender/studio/john.blend
blender --background --factory-startup --python assets-src/blender/studio/build_deck.py -- \
  --out public/models/studio/deck.glb --blend assets-src/blender/studio/deck.blend
blender --background --factory-startup --python assets-src/blender/studio/build_letters.py -- \
  --out public/models/studio/letters.glb

npm run models    # meshopt-compress the new exports, and derive john-lo.glb (the low tier's lighter John)
npm run stills    # with `npm run dev` running: re-render the stills shown without WebGL
```

`npm run models` keeps every node, transform, position and morph target exact, and refuses to write if anything the code relies on moved. Running it twice changes nothing. `npm run stills -- --only home,karbon` renders some of the stills, and `-- --base <url>` points it at another dev server.

## Accessibility and fallbacks

- **Semantic HTML.** Each page has one `h1`. In the tab order the section nav follows the top bar, and a skip link jumps past both. The album shelf is a single tab stop that you move along with the arrow keys.
- **Pause control.** The bottom bar's pause button stops all animation (WCAG 2.2.2), and the loop stops while the tab is hidden.
- **Reduced motion.** With `prefers-reduced-motion`, the opening sequence never plays, chapter changes become quick cross-fades, the pointer parallax is off and the character's idle motion is cut to a quarter.
- **No WebGL.** Without WebGL 2, with save-data, with `?nogl`, or when loading fails, each chapter shows a still of its scene, and nothing 3D is downloaded.
- **Music.** It never plays by itself, and nothing asks visitors to sign in.
- **Colour is never the only signal.** The current track is also underlined and marked `aria-current`, and the canvas only illustrates words that are already on the page.
