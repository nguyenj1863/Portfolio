# Performance

Every number here comes from one Windows laptop running Chrome, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## How it was measured

| | |
| --- | --- |
| Build | `next build`, then `next start`, served from localhost (no CDN) |
| Browser | Chrome 159, headless, driven by Playwright through the installed Chrome |
| Machine | AMD Ryzen AI 7 350 with a Radeon 860M (integrated GPU), Windows 11, WebGL through ANGLE on Direct3D 11 |
| Desktop profile | 1440×900, pixel ratio 1, no throttling. The tier is high. |
| Phone profile | 390×844, pixel ratio 3, touch (which picks the low tier), CPU slowed 4×. For loading, also "slow 4G": 1.6 Mbit/s down, 750 kbit/s up, 150 ms round trip. |
| Loading metrics | FCP, LCP and CLS from `PerformanceObserver`. TBT is the time each long task spends over 50 ms, summed from first paint until the studio is on, the opening sequence has finished and all three models have arrived, plus 3 s. Medians of three runs. |
| Frame metrics | `requestAnimationFrame` intervals over 5 s per chapter. Each chapter is opened by its own link with `?nointro` and measured 3.5 s after the studio turns on. |
| Stalls | Long tasks and CPU profiles of every chapter change, in the development build |
| Dates | 17–18 December 2026 |

The reference set below was measured on 18 December. The comparisons marked **on battery** were run later that day with the laptop unplugged. That run was slower across the board, including for code that hadn't changed, so compare numbers only within one set (see "Power and machine state").

## Loading

Reference set:

| | FCP | LCP | TBT | Studio visible |
| --- | --- | --- | --- | --- |
| Desktop, `?nointro` | 0.12 s | 0.12 s | 0 ms | 0.37 s |
| Desktop, first visit with the opening sequence | – | 5.28 s | 23 ms | at once |
| Phone, `?nointro` | 0.82 s | 0.82 s | 624 ms | 13.0 s |
| Phone, first visit with the opening sequence | – | 6.26 s | 800 ms | at once |

With the opening sequence the canvas shows at once: a particle knot runs while the models load. Layout shift stays under 0.01 (0.007 on desktop).

- **The words come first.** Without the opening sequence, the largest paint is the intro's heading, in plain HTML, at 0.12 s on desktop and 0.82 s on the phone profile. The studio arrives behind it.
- **With the opening sequence, LCP is late by design.** The words wait for the sequence to land, about 5 s. On a slow connection they come in at 5.2 s after the visit started whatever happens (before this rule they arrived at 16–17 s on the phone profile), and the sequence finishes behind them once the models are in, at about 15 s.
- **The phone's TBT** comes from a handful of tasks of 0.3–0.5 s with the CPU slowed 4×. Judging by their timing, they are starting the page, starting the studio, and processing the models when they arrive. They are not attributed beyond that.

### The low tier's lighter John

Same production build, back to back, phone profile with slow 4G, `?nointro`, **on battery**:

| | Downloaded | Models arrive | Studio on | TBT |
| --- | --- | --- | --- | --- |
| Full John (`john.glb`, 147k triangles) | 2343 KB | 14.2 s | 15.1 s | 2255 ms |
| Lighter John (`john-lo.glb`, 104k triangles) | 1842 KB | 11.4 s | 12.2 s | 1971 ms |

The low tier now loads the lighter model: 501 KB less to download and the studio on 2.9 s sooner on this profile. Each frame draws about 126k fewer triangles (see "Draw budget").

## What gets downloaded

Compressed sizes, as transferred:

| | Desktop (high tier) | Phone (low tier) |
| --- | --- | --- |
| HTML | 62 KB | 62 KB |
| CSS | 8 KB | 8 KB |
| JavaScript | 416 KB | 416 KB |
| Fonts | 119 KB | 119 KB |
| Models | 1706 KB | 1205 KB |
| API responses and other | 32 KB | 32 KB |
| **Total** | **2343 KB** | **1842 KB** |

Of the JavaScript, 111 KB is the page itself. The rest is three.js and the studio, which load only when the studio will run.

| Model | On disk | Compressed |
| --- | --- | --- |
| `deck.glb` | 489 KB | 185 KB |
| `letters.glb` | 694 KB | 335 KB |
| `john.glb` | 1805 KB | 1176 KB |
| `john-lo.glb` (low tier) | 968 KB | 676 KB |

The models were 7.1 MB as exported from Blender. `npm run models` brings them to 3.0 MB on disk. The compressed column assumes the server gzips `.glb` files, as `next start` does. Whether Vercel's CDN does was not checked.

## Frame rate

Reference set (the desktop path hasn't changed since):

| | Result |
| --- | --- |
| Desktop, 1440×900, pixel ratio 1 | 60 fps in every chapter, 99th percentile frame 16.8 ms, no frame over 20 ms |
| Desktop, 1440×900, pixel ratio 2 (2880×1800 pixels) | 60 fps in every chapter |
| Desktop with the frame-rate cap off | 384–688 fps depending on the chapter, median frame 0.5–2.5 ms: the headroom under 60 fps |
| Phone profile (low tier, 487×1055 pixels, measured with full John) | 60 fps in every chapter, with one 67 ms frame in Code Ninjas |

**On battery**:

| | Result |
| --- | --- |
| Desktop, 1440×900, pixel ratio 1 | 60 fps in every chapter, 99th percentile frame 16.9–18.0 ms, one frame in 3,600 over 20 ms (26 ms, in GreenShift) |
| Phone profile, lighter John | 43–60 fps per chapter |
| Phone profile, full John | 48–60 fps per chapter |

The phone profile slows the CPU, not the laptop's GPU, so there the frame is limited by main-thread work: animation, the cable's physics and about 150–330 draw calls. That is why the two Johns score alike. The lighter model saves GPU work, which this emulation can't show. On battery the adaptive resolution stepped down in the busiest scenes (Karbon, Guelph, Chromaticity, GreenShift, This Website).

## Draw budget

Per frame, in the development build, with the shadow pass included:

| Chapter | Draw calls | Triangles, medium and high tiers | Triangles, low tier |
| --- | --- | --- | --- |
| Home | 168 | 540,600 | 414,580 |
| Karbon Digital | 221 | 552,178 | 426,158 |
| Kal-Polymers | 328 | 592,924 | 466,904 |
| University of Guelph | 239 | 570,956 | 444,936 |
| Code Ninjas | 311 | 580,430 | 454,410 |
| Desktop Study Pet | 197 | 556,238 | 430,218 |
| Aasha | 223 | 543,144 | 417,124 |
| Chromaticity | 250 | 564,182 | 438,162 |
| GreenShift Toronto | 249 | 581,862 | 455,842 |
| This website | 181 | 543,758 | 417,738 |
| About Me | 172 | 537,522 | 411,502 |
| Contact | 155 | 534,444 | 408,424 |

Each chapter uses 44–59 shader programs and 12–36 textures.

John is drawn three times a frame (his mesh, its outline and his shadow), so the low tier's lighter John removes about 126k triangles from every chapter.

## Stalls

Chrome on Windows compiles each shader on first use and blocks the page meanwhile. The longest main-thread task around each event, development build at 1440×900, before and after compiling shaders ahead of time (commit 917d9c8):

| Event | Before | After |
| --- | --- | --- |
| The models arrive | 1174 ms | 140 ms |
| First chapter change (Karbon) | 1033 ms | none over 50 ms |
| Each later chapter's first visit | up to 341 ms | none over 50 ms |

With the CPU slowed 4×:

| Event | Before | After |
| --- | --- | --- |
| First chapter change (Karbon) | 1169 ms | 65 ms |
| First visit to Kal-Polymers | 502 ms | none over 50 ms |
| First visit to Guelph | 350 ms | 57 ms |
| First visit to Chromaticity | 232 ms | 149 ms |

## Power and machine state

Later the same day, with the laptop on battery and other programs open, the same build was much slower on the phone profile. With full John the studio came on at 15.1 s instead of 13.0 s, TBT rose from 0.6 s to 2.3 s, and the frame rate fell from 60 fps to 48–60 fps. The desktop profile, which doesn't slow the CPU, still held 60 fps. A visitor on a slow, busy or power-saving device will see something closer to the battery numbers than to the reference set.

## Not measured

- **Real phones and tablets.** The phone profile emulates the screen, touch and a slower CPU on a laptop. Its GPU, memory and thermals are the laptop's.
- **Other browsers.** Safari and Firefox were not measured. Safari's WebGL is a different implementation, and the shader-compile fixes above target ANGLE on Direct3D 11.
- **Other GPUs and displays.** No discrete GPU and no high-refresh display (frames here are capped at 60 Hz).
- **The deployed site.** Vercel's CDN, real networks, HTTP caching, and whether `.glb` files are served compressed.
- **Long visits.** Memory use, battery drain and thermal throttling over time.
