# Performance

Every number here comes from one Windows laptop, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## In short

- All 13 scenes run at 60 frames a second on the laptop's integrated graphics: in ordinary windows, at 2880 × 1800, and on an emulated phone with the processor slowed four times.
- Travelling between stops averages 59.8 on desktop and 59.6 on the phone profile.
- The first scene stands after 0.3 to 0.6 seconds on desktop, and after 1.2 to 1.4 on the phone profile. By then 0.65 to 1.1 MB have been downloaded; every scene together takes 2.3 MB.
- Nothing on the page shifts while it loads, and memory stops growing once every scene has been seen.

## How it was measured

| | |
| --- | --- |
| Build | `next build`, then `next start`, from localhost (no CDN) |
| Browser | Chrome 159, headless, driven by Playwright |
| Machine | AMD Ryzen AI 7 350, plugged in, Windows 11, 60 Hz. The page ran on the integrated Radeon 860M, through ANGLE on Direct3D 11 |
| Phone profile | 390 × 844, pixel ratio 3, touch, processor slowed 4×. The device gets the low tier and draws 585 × 1266 pixels |
| Frames | The time between animation frames, 2.3 seconds on every scene |
| Loading | First visits with an empty cache. Slow 4G is 1.6 Mbit/s with 150 ms of delay, 3G is 700 kbit/s with 300 ms |
| Date | 25 December 2026 |

## Frame rate

| At rest, all 13 scenes | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| 1536 × 740 | 60.0 fps | 18.4 ms | 0 of 1,788 |
| 1920 × 1080 | 60.0 fps | 18.4 ms | 0 of 1,790 |
| 2880 × 1800 | 60.0 fps | 18.0 ms | 0 of 1,787 |
| Phone profile | 60.0 fps | 17.7 ms | 0 of 1,787 |

| Travelling | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| Stop by stop, there and back, desktop | 59.8 fps | 50 ms | 2 of 1,342 |
| The same, 1366 × 768, processor slowed 4× | 59.6 fps | 50 ms | 6 of 1,351 |
| The same, phone profile | 59.6 fps | 50 ms | 7 of 1,352 |
| Long journeys, desktop | 59.8 fps | 50 ms | 2 of 1,101 |
| Long journeys, phone profile | 59.6 fps | 50 ms | 6 of 1,103 |

The few long frames are first times: a stop's words being laid out, or Chrome building one of its own drawing programs in an empty profile. On the way back there are none.

**Case studies** slide in and out at 60 frames a second. The very first one in a fresh browser profile is the exception: it takes three long frames (50 to 100 ms) while the browser builds what it needs to draw the panel. On the phone profile single frames of 33 ms remain.

**Headroom.** A frame costs the main thread 0.5 to 1.2 ms on desktop and 1.8 to 4.6 ms on the slowed phone profile, of the 16.7 available.

## What each scene draws

| Scene | Its models | Draw calls | Triangles |
| --- | --- | --- | --- |
| Home | 310 KB | 37 | 140,000 |
| Karbon Digital | 41 KB | 32 | 39,000 |
| Kal-Polymers | 65 KB | 52 | 39,000 |
| University of Guelph | 39 KB | 32 | 22,000 |
| Code Ninjas | 26 KB | 36 | 31,000 |
| Roblox | 28 KB | 37 | 25,000 |
| Study Pet | 33 KB | 34 | 27,000 |
| Aasha | 85 KB | 42 | 49,000 |
| Chromaticity | 80 KB | 43 | 48,000 |
| GreenShift | 148 KB | 93 | 133,000 |
| This Website | 66 KB, and the dessert from Home | 44 | 128,000 |
| Music | 23 KB | 25 | 22,000 |
| Contact | 53 KB, and both models from Home | 39 | 119,000 |
| Letters | 54 to 77 KB for each of three cuts | | |

Model sizes are what is downloaded. The files are compressed in the repository, so they don't depend on the host.

## Loading

| First visit | First paint | Its scene in place | All scenes ready |
| --- | --- | --- | --- |
| Homepage, desktop | 0.3 s | 0.6 s | 4.3 s |
| Any other stop, desktop | 0.1 to 0.2 s | 0.3 to 0.4 s | 1.3 to 1.4 s |
| Homepage, phone profile | 0.3 s | 1.3 s | 6.2 s |
| Any other stop, phone profile | 0.2 to 0.4 s | 1.2 to 1.4 s | 3.3 to 3.5 s |

Two visits each to the homepage, `/karbon`, `/chromaticity`, `/more/greenshift` and `/music`.

| Slow connections, 1440 × 900 | Words can be read | Scene in place |
| --- | --- | --- |
| Homepage, slow 4G | 0.5 s | 5.8 s |
| `/karbon`, slow 4G | 0.5 s | 5.2 s |
| Homepage, 3G | 0.9 s | 12.8 s |
| `/karbon`, 3G | 0.9 s | 10.3 s |

- **Words come with the first paint, everywhere.** The scene builds beside them. On the homepage they don't wait for the opening.
- **Nothing shifts.** Cumulative Layout Shift is at most 0.0005.
- **The other scenes wait their turn.** They are built one at a time, and only while nothing moves. On the homepage they also wait for the opening to end.

| Downloaded, all 13 scenes | |
| --- | --- |
| Models and HTML | 1,190 KB |
| Pictures, most of it album covers | 560 KB |
| JavaScript | 470 KB |
| Fonts | 108 KB |
| CSS | 13 KB |
| **Total** | **2.3 MB** |

The page needs 160 KB of the JavaScript, by Next's count. The rest is three.js and the scenes, and isn't requested when the stage can't run.

## Stalls

The longest stretch in which the main thread was busy during a first visit was 180 ms on the homepage and 100 ms on the other stops, on desktop. On the phone profile single tasks take 50 to 320 ms while the page starts, and up to 130 ms while the other scenes build. They don't fall into a journey, because building pauses while anything moves.

The longest one contains the block of dots that every surface shares (`src/lib/stage/stipple/grain.ts`, 35 ms before the slowdown). It is made while the graphics card builds the first shaders, so the scene doesn't wait for it alone.

Shaders are compiled in the background where the browser can do that (Chrome can, Firefox can't).

## When the machine can't keep up

Fewer pixels are drawn only if that makes frames quicker (`src/lib/stage/pace.ts`). These three were measured on 24 December, before the scenes were redrawn; the file has not changed since.

| Situation | What happened |
| --- | --- |
| Browser capped at 30 frames a second, as on an iPhone saving power | Full resolution all the way |
| No graphics chip at all (software rendering), phone profile | Resolution down to 55% within eight seconds, then back up to 70% |
| The same in a 1366 × 768 window | 70%. Slow, but everything works |

While a case study is open the stage slows down, stops, and then isn't drawn at all.

## Memory

Four rounds through all 13 scenes: 472 GPU geometries, 77 textures and 60 shader programs after the first and after the fourth, 724 elements on the page throughout, and a JavaScript heap of 32 MB. All scenes stay loaded, so coming back to one costs nothing.

## Other browsers

Firefox 162 and WebKit 27.2, in the Windows builds that Playwright ships, were walked through all stops, a case study, the receipt, letters and labels that were picked up, and a turn of the sculpture, at 1440 × 900 and with a phone's screen. Everything worked and looked the same as in Chrome.

| At rest | 1440 × 900 | Phone's screen |
| --- | --- | --- |
| Firefox | 60 fps | 60 fps |
| WebKit | 62 to 65 fps | about 40 fps |

WebKit shares its engine with Safari but not Apple's graphics stack, so it says nothing about speed on an iPhone.

## Not measured

- **Real phones and tablets.** The phone profile has a phone's screen and a slowed processor, but the laptop's graphics chip, memory and cooling.
- **Safari itself,** on macOS or iOS.
- **Other graphics chips,** and displays faster than 60 Hz.
- **The deployed site.** Real networks and a CDN.
- **Long visits.** Battery drain, heat, and running unplugged.

To repeat any of this, `window.__stage.engine.stats` has the frame time, resolution and draw counts of the running page, and `?quality=low` gives a desktop the phone tier.
