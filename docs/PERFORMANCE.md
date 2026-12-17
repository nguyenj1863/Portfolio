# Performance

The measurements below come from one machine, so read them as a baseline, not a guarantee. There is a list of what was **not** measured at the end.

## How it was measured

| | |
| --- | --- |
| Build | `next build` then `next start` (production), served from localhost |
| Browser | Chrome 159.0.8154.59, headless, driven by Playwright |
| GPU | AMD Radeon 860M (integrated), ANGLE on Direct3D 11, Windows 11 |
| Frame timing | `requestAnimationFrame` deltas collected in the page, 1440×900 at DPR 1, tier forced with `?quality=` |
| Slow-frame attribution | Long Animation Frames API (`long-animation-frame` entries) |
| Date | December 2026 |

"Phone" and "tablet" results come from emulated viewports (size, touch and pixel ratio) on the same desktop GPU, not from real devices.

## Frame times

Three scenarios per tier: the homepage idling for 3 s; clicking Recent Projects (glide, cloud travel and morph) and recording 2.5 s; and scrolling `/work` with 16 wheel steps.

| Tier | Points | Idle home | Navigate to /work | Scroll /work |
| --- | --- | --- | --- | --- |
| low | 8,192 | 60 fps · p95 16.8 ms · max 16.8 ms | 59 fps · p95 16.8 ms · **one slow frame, 50–67 ms across three runs** | 60 fps · p95 16.8 ms · max 17.1 ms |
| medium | 12,288 | 60 fps · p95 16.8 ms · max 17.4 ms | 60 fps · p95 16.8 ms · max 16.8 ms | 60 fps · p95 16.8 ms · max 17.1 ms |
| high | 16,384 | 60 fps · p95 16.8 ms · max 16.8 ms | 60 fps · p95 16.8 ms · max 16.9 ms | 60 fps · p95 16.8 ms · max 17.0 ms |

**About the one slow frame.** It happens on the first navigation in a freshly launched browser, whichever tier runs first. The suite runs "low" first, which is why it shows up there; a separate run with "high" first dropped one frame (33 ms) on high instead.

The Long Animation Frame entry for it shows:

- no script, and 0 ms of blocking;
- rendering started 46 ms into the frame.

So the main thread was idle, waiting on the GPU process. That looks like Chrome's own cold raster and compositor caches the first time the panel's content is painted. The site's code doesn't run in that gap. Repeating the navigation in two fresh pages of the same browser gave no frames over 25 ms.

Warming the site's own WebGL programs early (`compileAsync` for the character and the cloud, before they are shown) did not change it.

## Getting to the 3D

Time from the `load` event until the 3D character replaced the illustration, on localhost (no network delay):

| Viewport | Home | /about |
| --- | --- | --- |
| 375×812 | 610 ms | (character hidden on small interior pages by design) |
| 390×844 | 237 ms | (hidden) |
| 430×932 | 262 ms | (hidden) |
| 768×1024 | 293 ms | (hidden) |
| 1366×768 | 299 ms | 208 ms |
| 1440×900 | 298 ms | 185 ms |
| 1920×1080 | 349 ms | 217 ms |
| 2560×1440 | 424 ms | 349 ms |

The illustration is in the server-rendered HTML, so the page looks finished before any of this happens. On a real connection, add the download time for the bytes below.

## What gets downloaded

| What | Size | When |
| --- | --- | --- |
| Shared JavaScript (framework and app shell) | 100 kB | first load, every page |
| Route JavaScript | 0.1–7.4 kB per route | with the route |
| three.js and loaders (two chunks) | 84 KB + 61 KB gzipped | after first paint, via a dynamic import |
| Stage code (character, cloud, morphs) | 12.6 KB gzipped | with three.js |
| Character model `john.glb` | 491 KB raw, 290 KB gzipped | after the stage starts |
| Point cloud, per object | 57 KB (low) / 86 KB (medium) / 115 KB (high) | only when a page needs that object; low and medium use one HTTP range request for their prefix |
| Posters (still of each object) | 23–45 KB each, 354 KB for all 12 | lazily, only for slots on the page |
| Illustration (fallback) | 62 KB | first load; frame 2 only when the illustration talks |

The production client bundle contains no dev-tools code. The only remnants are two one-line hooks on the stage (`debugPin`, `debugRefit`) that the tools call.

## Runtime behaviour

- **One canvas, one loop.** A single WebGL context renders everything. A single `requestAnimationFrame` ticker drives all motion and stops while the tab is hidden.
- **Draw calls:** the character (one call per mesh plus its outline) and one call for the whole point cloud. Nothing else is drawn in WebGL.
- **Adaptive resolution.** The tier caps the pixel ratio (1.5 / 1.75 / 2). If the smoothed frame time stays above 24 ms for 2.5 s in total, the stage lowers its pixel ratio by 20%, down to 60% of the cap. It does not raise it again during the visit.
- **No shader-compile hitch when 3D appears.** The character and cloud programs are compiled with `compileAsync` before they are first shown.
- **Memory.** The JS heap was 19.2 MB after the first load and 18.7 MB after 24 navigations, so there is no growth across navigations.
  - Slot handles and observers are released when a page unmounts.
  - The cloud reuses one set of GPU buffers for every object.
  - Each object's points are fetched once and kept for the visit (at most 12 × 115 KB).
  - The whole stage (renderer, character, cloud) is disposed if its provider unmounts.

## Tier selection

`src/lib/stage/quality.ts`:

- **low** if the main pointer is coarse (phones, tablets), or the device reports 4 or fewer CPU cores, or 4 GB or less memory;
- **high** if there are 8+ cores and the window is at least 1280 px wide;
- **medium** otherwise.

`?quality=low|medium|high` overrides this. Every tier uses the same objects: lower tiers just use fewer points from the start of the same files.

## Not measured

- Real phones and tablets: GPU, thermals and Safari's WebGL.
- Firefox and Safari in general. Testing was Chrome only.
- Throttled networks, and Lighthouse or Core Web Vitals scores.
- Long sessions beyond 24 navigations.
