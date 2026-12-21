# Performance

Every number here comes from one Windows laptop, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## In short

- All 13 scenes run at 60 frames a second on the laptop's integrated graphics, at 1440 × 900 and at 2880 × 1800, and on an emulated phone with the processor slowed four times.
- A first visit downloads 1.6 MB before the opening has finished. Seeing every scene takes 3.5 MB.
- Nothing on the page shifts while it loads, and memory stops growing once every scene has been seen.

## How it was measured

| | |
| --- | --- |
| Build | `next build`, then `next start`, from localhost (no CDN) |
| Browser | Chrome 159, headless, driven by Playwright |
| Machine | AMD Ryzen AI 7 350, plugged in, Windows 11, 60 Hz. The page ran on the integrated Radeon 860M, through ANGLE on Direct3D 11, and not on the laptop's GeForce |
| Desktop profile | 1440 × 900, pixel ratio 1. The device gets the high tier |
| Phone profile | 390 × 844, pixel ratio 3, touch, processor slowed 4×. The device gets the low tier and draws 585 × 1266 pixels |
| Frames | The time between animation frames for three seconds, on each scene's own address with `?nointro`, starting 3.5 s after the scene is ready, while it plays its story |
| Loading | First visits with an empty cache. Slow 4G is 1.6 Mbit/s with 150 ms of delay, 3G is 700 kbit/s with 300 ms |
| Date | 21 December 2026 |

## Frame rate

| | Average, all 13 scenes | 99th percentile | Longest frame |
| --- | --- | --- | --- |
| Desktop, 1440 × 900 | 60 fps | 16.8 to 17.6 ms | 17.6 ms |
| Desktop, 2880 × 1800 | 60 fps | 16.8 to 17.1 ms | 17.9 ms |
| Phone profile | 60 fps | 16.8 to 17.0 ms | 18.8 ms |

No frame took longer than 20 ms in any of the 65 runs.

To see how much room is left, the desktop profile was also run without the browser's frame limit. It averaged between 449 frames a second (Study Pet) and 1,494 (This Website), so a frame costs about 0.7 to 2.2 ms of the 16.7 available. In those runs the browser queues frames faster than they finish and pauses now and then to catch up, so they say something about cost and nothing about smoothness.

## What each scene draws

| Scene | Model | Compressed | Dots, high tier | Dots, low tier | Draw calls | Triangles |
| --- | --- | --- | --- | --- | --- | --- |
| Introduction | 911 KB | 388 KB | 601,000 | 335,000 | 38 | 74,000 |
| Karbon Digital | 1,115 KB | 450 KB | 419,000 | 199,000 | 71 | 272,000 |
| Kal-Polymers | 575 KB | 213 KB | 419,000 | 199,000 | 155 | 171,000 |
| University of Guelph | 279 KB | 130 KB | 529,000 | 278,000 | 101 | 77,000 |
| Code Ninjas | 567 KB | 253 KB | 307,000 | 146,000 | 134 | 115,000 |
| Roblox | 423 KB | 191 KB | 224,000 | 106,000 | 98 | 84,000 |
| Desktop Study Pet | 402 KB | 179 KB | 735,000 | 350,000 | 73 | 64,000 |
| Aasha | 238 KB | 122 KB | 406,000 | 193,000 | 71 | 44,000 |
| Chromaticity | 395 KB | 167 KB | 373,000 | 178,000 | 127 | 58,000 |
| GreenShift | 621 KB | 262 KB | 477,000 | 227,000 | 76 | 39,000 |
| This Website | 80 KB | 25 KB | 148,000 | 70,000 | 30 | 14,000 |
| Beyond Coding | 299 KB | 109 KB | 288,000 | 137,000 | 52 | 52,000 |
| Contact | the Introduction's | | 271,000 | 178,000 | 38 | 17,000 |
| Letters on the plinth | 694 KB | 339 KB | | | | |

The triangles are the paper and ink layers under the dots; both tiers draw the same ones. The compressed sizes need a server that compresses `.glb` files, as `next start` does.

## When the machine can't keep up

Fewer pixels are drawn only if that makes frames quicker (`src/lib/stage/pace.ts`). In the browser:

| Situation | What happened |
| --- | --- |
| Browser capped at 30 frames a second, as on an iPhone saving power | Full resolution from the first frame to the last |
| The same cap, arriving mid-visit | Two seconds at 85% and 70%, then full resolution for good |
| 25 ms of extra work on the main thread in every frame | The same two seconds, then full resolution |
| No graphics chip at all (software rendering, phone profile) | Down to 55% within seven seconds, 32 frames a second |

## Loading

| First visit | First words on screen | Scene in place |
| --- | --- | --- |
| Homepage, fast connection | 3.3 to 3.4 s, when the opening reveals them | 0.9 to 1.0 s |
| Homepage, phone-sized, fast connection | 3.4 s | 0.9 s |
| Homepage, slow 4G | 2.8 s | 7.6 s |
| Homepage, 3G | 0.9 s | 16.2 s |
| A stop's own address (`/karbon`), slow 4G | 0.5 s | 7.9 s |

- **On the homepage the words are late by design.** They wait for the opening, which starts 0.3 s into the visit. Largest Contentful Paint is therefore 3.8 to 4.4 s there, and a tool that scores it will complain.
- **A slow connection doesn't wait for the opening.** If the stage isn't there after about two and a half seconds, the words show and the opening is skipped. On 2G and 3G it is never tried.
- **Every other address shows its words with the first paint.** The scene builds beside them.
- **Nothing shifts.** Cumulative Layout Shift is 0 on all 13 entries, on both profiles.

| Downloaded | Homepage, until the opening ends | A visit to all 13 scenes |
| --- | --- | --- |
| HTML and CSS | 12 KB | 12 KB |
| JavaScript | 366 KB | 492 KB |
| Fonts | 98 KB | 108 KB |
| Models | 1,178 KB | 2,834 KB |
| Images and data | none | 36 KB, and 128 KB of album covers from Wikimedia |
| **Total** | **1.6 MB** | **3.5 MB** |

The page itself needs 136 KB of that JavaScript, by Next's count. The rest is three.js and the scenes, and isn't requested when the stage can't run.

## Stalls

The longest stretch in which the main thread was busy, on a first visit to each stop. It varies a good deal from run to run, so these are medians, with the worst in brackets, of six runs on desktop and eight on the phone profile.

| | Desktop | Phone profile |
| --- | --- | --- |
| Arriving on the homepage | 266 ms (366), as the page starts | 162 ms (249) |
| Changing to Study Pet | never over 50 ms | 143 ms (240) |
| Changing to Guelph | never over 50 ms | 124 ms (238) |
| Changing to Beyond Coding | never over 50 ms | 102 ms (174) |
| Changing to any other stop | never over 50 ms | under 60 ms (119) |

Dots are computed in web workers, and shaders are compiled in the background before they are needed where the browser supports it (Chrome does, Firefox doesn't).

## Memory

Walking through all 13 scenes twice: 46 GPU geometries at the start, 53 after the first round and 53 after the second. Textures stay level as well, and the JavaScript heap goes from 56 MB to 92, then 93. The stage keeps the current scene and its neighbours and frees the others.

## Other browsers

Firefox 162 and WebKit 27.2, in the Windows builds that Playwright ships, were walked through all ten stops at 1440 × 900. The picture is the same as in Chrome, there were no errors, and both held 60 frames a second or slightly more (longest frame 17 ms in Firefox, 30 ms in WebKit). WebKit was also checked at phone size for layout. It shares its engine with Safari but not Apple's graphics stack, so it says nothing about speed on an iPhone.

## Not measured

- **Real phones and tablets.** The phone profile has a phone's screen and a slowed processor, but the laptop's graphics chip, memory and cooling.
- **Safari itself,** on macOS or iOS.
- **Other graphics chips,** and displays faster than 60 Hz.
- **The deployed site.** Real networks, Vercel's CDN, and whether it compresses `.glb` files.
- **Long visits.** Battery drain, heat, and running unplugged.

To repeat any of this, `window.__stage.engine.stats` has the frame time, resolution and draw counts of the running page, and `?quality=low` gives a desktop the phone tier.
