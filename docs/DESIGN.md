# Design notes

How the 3D version of the site was decided: what was studied, what was borrowed, what was rejected, and the specs the build follows. For setup and how-tos, see the [README](../README.md).

## The brief, in one paragraph

Keep the homepage John already had: the nameplate, the icons, the three links, the speech bubble and the illustrated character with headphones and a record player, on a dark monochrome page. Make it feel simple at first and reveal its three-dimensional nature gradually. Recruiters must never have to fight it: no loaders, intros, scroll hijacking, hidden controls or required 3D interaction.

## Research

### Inspiration: Andrey Solin's portfolio

Source: the Awwwards clip supplied with the brief ([video](https://assets.awwwards.com/awards/element/2026/11/6b0c1c6cb0ccf772430141.mp4), 13.1 s, 1600×1200, 30 fps) and the live site, [andreysol.in](https://www.andreysol.in). The clip was studied frame by frame. On the live site, only public page metadata was looked at: loaded scripts, preloads and globals. None of its code, content, branding or assets were copied.

**Observed in the clip:**

- A stippled point-cloud portrait stands on a round plinth, with the name as extruded 3D letters curving around the plinth's rim.
- Scrolling moves through a career timeline. Each employer gets a small diorama made of dots on the same plinth: a robot with HTML blocks, an easel and desk, an isometric city. The plinth turns to bring the next employer's name around.
- Between employers, a coarse halftone-dot wipe crosses the screen and the theme flips between light and dark. The dots scatter and re-form into the next object.
- Small labels ("HTML", "Vue", "Styles") float around each object. A timeline with year ticks runs along the bottom. Text columns sit left (role, story) and right ("What I did").
- Behind everything is a wireframe perspective room.

**Verified on the live site (page metadata):**

- It preloads three binary point files: `portrait-dots.bin`, `portrait-dots-100k.bin` and `portrait-dots-140k.bin`, which suggests quality tiers by point count.
- It uses a single full-viewport canvas.
- `window.__THREE__` and `window.lenis` are present, i.e. three.js plus Lenis smooth scrolling.

**Inferred, not verified:** that the dioramas are precomputed point sets and not sampled at runtime, and that the scroll position drives the morph progress directly.

### Other sources

- **The previous version of this site.** Next.js 15, the illustrated homepage, Last.fm "now playing", favourite albums and a recommendation form, all kept. Problems fixed in passing:
  - the custom fonts never loaded (the browser reported no loaded font faces);
  - `/api/lastfm` returned 500 in production;
  - GreenShift's links pointed at a different project;
  - large unoptimised images (a 362 KB favicon, 100 KB+ tech icons).
- **The experimental repo** (`nguyenj1863/website`, Vite + React Three Fiber; used read-only). It tried a 3D homepage with name write-on colours, glowing disc rims, a tree model and a dev placement tool for models. The placement-tool idea is kept, as the dev-only stage tools. The tree is not: the brief rules out a realistic tree and giant 3D environments.
- **The character references:** the original listening illustration, which stays as the fallback and the first frame anyone sees, and John's character base sheet, which set the proportions.

## Observed vs. adapted

| In the reference | Here |
| --- | --- |
| Point cloud morphing between objects, one per career step | Kept, as the core idea. One persistent cloud morphs between 12 objects, one per project, employer and page. |
| Precomputed binary point files in several sizes | Adapted. One file per object in 4,096-point chunks. Any prefix is an even subset, so tiers download 8k, 12k or 16k points from the same file with one range request. |
| A single full-viewport canvas | Kept. One fixed canvas for the whole visit, behind the text, with no pointer events. |
| Morphs driven by scroll position, with smooth-scroll (Lenis) | Rejected: that is scroll hijacking. Native scrolling picks which object is current (whichever slot is nearest the reading line). The morph then runs on its own clock and can be interrupted at any time. |
| Full-screen halftone wipes and light/dark theme flips | Rejected: they block reading and break the dark monochrome brand. Kept as texture only: halftone shading on the character, and a stipple dissolve when he appears. |
| Plinth with the extruded name | Rejected: that is the reference's signature. The nameplate stays John's own. |
| Wireframe room | Rejected (no giant 3D environments). The existing soft fluid background stays. |
| A small warm accent on a monochrome scene | Adapted, with the warm tan the site already used for its glow (`--accent`), for record labels, accents and achievements. |

## Concepts considered

1. **Listening room (selected).** The homepage stays as it was, except that the character is now a 3D model drawn exactly where the illustration was. His record lifts off the player as a point cloud and becomes whatever you are reading about: a skeleton for Chromaticity, a skyline for GreenShift, a headset for the help desk job. Opening a page glides the column into a sidebar instead of cutting to a new layout, and going home glides it back. The 3D only ever decorates the text beside it.
2. **Turntable stage.** One central platter, with every object assembling on it as you scroll and the name around the rim. This is closest to the reference. It was rejected because it replaces the nameplate composition, needs a pinned, scroll-driven page, and would read as a copy of the reference's signature.
3. **Desk diorama.** A small 3D room around the character, with the navigation as objects in it (a crate of records for projects, and so on). It was rejected as a 3D environment that forces exploration: a recruiter would have to learn the scene to find a CV-level fact.

The listening room won because it is the only concept that keeps the homepage pixel-for-pixel recognisable while still having a signature moment. The record becoming the cloud ties the new 3D layer to the character John already had.

## Art spec

**Character**

- Built procedurally by `assets-src/blender/build_character.py`, with no purchased or generated assets.
- Proportions are about 2.5 heads (a large round head, short body), matching John's character base.
- Palette: near-white skin and shirt, near-black hair and headphones, grey record player, tan record label.
- Rendering:
  - A toon shader with one hard light/shadow split and a small highlight band.
  - The split dissolves into screen-space halftone dots, echoing the illustration's screen-tone.
  - An inked inverted-hull outline.
- The face is drawn in the shader, not modelled: open eyes, blinks, closed "listening" arcs, the happy face, smile and mouth all blend continuously.
- Rigged with simple named nodes (hips, spine, chest, neck, head, hair, headphones, prop, record, tonearm). Motion is procedural, so there are no animation clips to load.
- It must fill the illustration's box, so the swap is a dissolve, not a jump. The illustration remains the fallback.

**Point cloud**

- 12 objects, each modelled in `build_point_targets.py` from simple primitives and sampled to 16,384 points.
- 30% of the points sit on creases and open edges, so silhouettes read at small sizes.
- Each point stores a tone and a flag for the tan accent, for example the record label or the pose keypoints on the Chromaticity skeleton.
- Points are round and soft-edged. Each one shows only when its lit brightness beats its own random threshold (a stochastic stipple), and points facing away are dimmed, so the cloud shades like a drawing instead of glowing.
- The cloud sits under the text (canvas z-index 2, text z-index 3), so cards stay readable over it.

**Type and surface:** Manrope for text and DM Mono for small labels, served by `next/font` so they actually load. The rest is unchanged from the existing site: hand-drawn ellipses around headings, offset "sticker" shadows on cards, and pills for links and tech badges.

## Motion spec

- **One clock.** Every animation runs on a single `requestAnimationFrame` ticker, with the frame time capped at 1/20 s so a background tab never jumps.
- **Springs, not tweens.** Layout, hover, gaze, body and cloud travel are damped springs solved in closed form (`SPRINGS` in `src/lib/motion/spring.ts`). They behave the same at 30, 60 or 144 Hz. Any spring can be retargeted mid-flight, which is what makes every transition interruptible.

| Spring | Frequency | Damping | Used for |
| --- | --- | --- | --- |
| `layout` | 1.05 Hz | 1.0 | column glide home ↔ inside |
| `layoutTrail` | 0.92 Hz | 1.0 | lower half of the column, trailing slightly |
| `ui` | 3.2 Hz | 0.86 | hover and press, nameplate tilt |
| `body` | 1.6 Hz | 0.72 | character lean and head turns |
| `gaze` | 2.6 Hz | 0.92 | where the character looks |
| `travel` | 1.15 Hz | 0.95 | cloud moving between slots |

- **Morph** (`MORPH_DEFAULTS`):
  - 0.7 s per point, plus a 0.4 s stagger that sweeps across the object in the direction of travel.
  - Light scatter (0.16), a small lift and a swirl, then a short settle (τ = 0.14 s).
  - A new target mid-morph starts from where the points are, so nothing snaps.
- **Latest intent wins.** Clicking another link mid-glide retargets the same springs. Nothing queues and nothing blocks navigation. Leaving an interior page keeps it rendered while it glides out (`FrozenRouter`), and the new page renders immediately.
- **The character listens.**
  - A nod at 1.35 Hz with a slight sway, and the record spinning at 33⅓ rpm. This is not synced to any real track.
  - Left alone, he listens with his eyes closed. He opens them when something holds his attention: the pointer near him, the speech bubble, or an arrival on a new page. With eyes open, he blinks every 2.6–5.4 s.
  - Hovering him opens his eyes and turns his head toward you. Clicking gives a hop, a happy face, a faster spin of the record and a retyped greeting.
  - While you read, he glances at what you hover, such as album covers.
- **Reduced motion** (`prefers-reduced-motion`):
  - The layout snaps and there is no idle motion.
  - Morphs become 0.35 s in-place cross-fades with no scatter, and the cloud jumps between slots.
  - The character stays still (no nod, sway, lean, hop, head turns or record spin). Only his face reacts, by opening his eyes and glancing.

## Accessibility decisions

- All content is HTML: one `h1` per page, and on the homepage the name is the heading. The canvas is decorative (`aria-hidden`), and every cloud slot has a text description.
- Keyboard:
  - The skip link comes first, and the tab order matches the visual order.
  - After navigation, focus moves to `main`.
  - The character is a real button ("Say hi to John").
  - The mobile menu is a dialog that traps focus and closes with Escape.
- No autoplaying audio, no music-service login, and no webcam request. The Chromaticity demo is described and shown as a GIF, never run.
- Without WebGL, the original illustration and still posters of each object remain. There is no Classic/3D toggle, because the page already works either way.
