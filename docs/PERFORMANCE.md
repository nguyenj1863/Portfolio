# Performance

Every number here comes from one Windows laptop, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## In short

- All 13 scenes run at 60 frames a second on the laptop's integrated graphics: in ordinary windows, at 2880 × 1800, and on an emulated phone with the processor slowed four times.
- Turning from one stop to the next averages 59.8 on desktop and 59.9 on the phone profile.
- On desktop the first scene stands after 0.3 to 0.5 seconds, and by then 0.7 to 1.2 MB have been downloaded. All 13 scenes together take 3.6 MB, and the second Roblox island 0.2 more once somebody goes there.
- On the phone profile the first scene takes 1.4 to 2.3 seconds, and only the scenes nearby are fetched: 1.7 to 2 MB.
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
| Date | 26 December 2026 |

## Frame rate

| At rest, all 13 scenes | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| 1440 × 900 | 60.0 fps | 17.1 ms | 0 of 1,788 |
| 1920 × 1080 | 60.0 fps | 17.9 ms | 0 of 1,791 |
| 2880 × 1800 | 60.0 fps | 17.9 ms | 0 of 1,786 |
| Phone profile | 59.9 fps | 50 ms | 1 of 1,791 |

| Travelling | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| Stop by stop, there and back, desktop | 59.8 fps | 67 ms | 2 of 1,788 |
| The same, 1366 × 768, processor slowed 4× | 59.6 fps | 50 ms | 11 of 1,803 |
| The same, phone profile | 59.9 fps | 50 ms | 1 of 1,811 |
| Long journeys, desktop | 59.9 fps | 50 ms | 1 of 1,103 |
| Long journeys, phone profile | 60.0 fps | 17 ms | 0 of 1,108 |

The few long frames are first times: a stop's words being laid out, or the second island of the Roblox scene, which is built when the visitor gets there (67 ms). On the way back there are none on desktop.

**Case studies** slide in and out at 60 frames a second on desktop. The very first one in a fresh browser profile is the exception: it takes two long frames (50 and 133 ms) while the browser builds what it needs to draw the panel. On the phone profile the first one has two of 100 and 117 ms, the next one 67 ms, and after that single frames of 33 to 50 ms remain.

**Headroom.** A frame costs the main thread 0.7 to 1.7 ms on desktop and 2.5 to 5.5 ms on the slowed phone profile, of the 16.7 available.

## What each scene draws

| Scene | Its models | Draw calls | Triangles |
| --- | --- | --- | --- |
| Home | 514 KB | 53 | 181,000 |
| Karbon Digital | 226 KB | 95 | 122,000 |
| Kal-Polymers | 276 KB | 133 | 138,000 |
| University of Guelph | 199 KB | 64 | 140,000 |
| Code Ninjas | 230 KB | 59 | 72,000 |
| Roblox | 208 KB, then 223 KB for the second island | 80 | 221,000 |
| Study Pet | 32 KB | 34 | 43,000 |
| Aasha | 196 KB | 48 | 107,000 |
| Chromaticity | 81 KB | 50 | 74,000 |
| GreenShift | 145 KB | 95 | 157,000 |
| Behind the Site | 14 KB, and the dessert from Home | 40 | 188,000 |
| Off the Clock | 74 KB, and the windmill from Roblox | 74 | 172,000 |
| Contact | 95 KB, and both models from Home | 61 | 183,000 |
| The letters of the titles | 138 KB | | |

Model sizes are what is downloaded. The files are compressed in the repository, so they don't depend on the host. A test holds them to 2.6 MB in all and 780 KB on a first visit (`tests/models.test.mjs`).

## Loading

| First visit | First paint | Its scene in place | Everything ahead is ready |
| --- | --- | --- | --- |
| Homepage, desktop | 0.5 s | 0.5 s | 4.8 s |
| Any other stop, desktop | 0.1 to 0.2 s | 0.3 to 0.4 s | 1.4 to 1.6 s |
| Homepage, phone profile | 1.2 to 1.3 s | 1.5 to 1.7 s | 4.8 to 5.2 s |
| Any other stop, phone profile | 0.3 to 0.5 s | 1.4 to 2.3 s | 2.6 to 3.7 s |

Two visits each to the homepage, `/karbon-digital`, `/chromaticity`, `/greenshift` and `/off-the-clock`. On the homepage the scene is ready under the dome by then. On desktop everything ahead means all 13 scenes; a small device builds two stops on either side of the visitor, and the others when it gets closer to them.

**The opening.** On the homepage's first visit in a tab, the words come with the opening and not with the first paint. On desktop it begins after 0.3 to 0.5 seconds, the words stand at 2.4 to 2.7 and it is over at 2.8 to 3.1. When it can't begin within 2.4 seconds, the page shows itself without it. That is why a slow line has its words on the homepage later than elsewhere:

| Slow connections, 1440 × 900 | Words can be read | Scene in place |
| --- | --- | --- |
| Homepage, slow 4G | 3.4 s | 7.4 s |
| `/karbon-digital`, slow 4G | 0.4 s | 6.3 s |
| Homepage, 3G | 3.8 s | 15.3 s |
| `/karbon-digital`, 3G | 0.9 s | 12.9 s |

- **Everywhere else, words come with the first paint.** The scene builds beside them.
- **Nothing shifts.** Cumulative Layout Shift is at most 0.0001.
- **The other scenes wait their turn.** They are built one at a time, and only while nothing moves. On the homepage they also wait for the opening to end.

| Downloaded, all 13 scenes | |
| --- | --- |
| Models and HTML | 2,450 KB |
| Pictures, most of it album covers | 560 KB |
| JavaScript | 520 KB |
| Fonts | 138 KB |
| CSS | 14 KB |
| **Total** | **3.6 MB** |

The page needs 164 KB of the JavaScript, by Next's count. The rest is three.js and the scenes, and isn't requested when the stage can't run.

## Stalls

The longest stretch in which the main thread was busy during a first visit was 156 ms on the homepage and 90 ms on the other stops, on desktop. On the phone profile single tasks take 50 to 460 ms while the page starts, and up to 350 ms while the scenes nearby build. They don't fall into a journey, because building pauses while anything moves.

The longest one contains the block of dots that every surface shares (`src/lib/stage/stipple/grain.ts`, 35 ms before the slowdown). It is made while the graphics card builds the first shaders, so the scene doesn't wait for it alone.

Shaders are compiled in the background where the browser can do that (Chrome can, Firefox can't).

## When the machine can't keep up

Fewer pixels are drawn only if that makes frames quicker (`src/lib/stage/pace.ts`).

| Situation | What happened |
| --- | --- |
| Browser capped at 30 frames a second, as on an iPhone saving power | Full resolution all the way |
| No graphics chip at all (software rendering), phone profile | 36 frames a second at first. Resolution down to 70% within twelve seconds, then 52 to 58 |
| The same in a 1366 × 768 window | 70 to 85%, and 20 frames a second. Slow, but everything works |

While a case study is open the stage slows down, stops, and then isn't drawn at all.

## Memory

Four rounds through all 13 scenes: 695 GPU geometries, 82 textures and 87 shader programs after the first and after the fourth, 928 elements on the page throughout, and a JavaScript heap of 56 to 57 MB. Scenes that have been built stay loaded, so coming back to one costs nothing.

With all 13 built, Chrome's graphics process holds about 910 MB, against 124 MB with an empty page. A small device builds fewer scenes at a time for that reason. What it comes to on a real phone hasn't been measured.

## Other browsers

Firefox 162 and WebKit 27.2, in the Windows builds that Playwright ships, were walked through all stops, a case study, letters and labels that were picked up, and a turn of the sculpture, at 1440 × 900 and with a phone's screen. Everything worked and looked the same as in Chrome. WebKit is slower with a phone's screen, 36 to 47 frames a second. It shares its engine with Safari but not Apple's graphics stack, so that says nothing about speed on an iPhone.

## Not measured

- **Real phones and tablets.** The phone profile has a phone's screen and a slowed processor, but the laptop's graphics chip, memory and cooling.
- **Safari itself,** on macOS or iOS.
- **Other graphics chips,** and displays faster than 60 Hz.
- **The deployed site.** Real networks and a CDN.
- **Long visits.** Battery drain, heat, and running unplugged.

To repeat any of this, `window.__stage.engine.stats` has the frame time, resolution and draw counts of the running page, and `?quality=low` gives a desktop the phone tier.
