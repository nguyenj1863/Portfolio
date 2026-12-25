# Performance

Every number here comes from one Windows laptop, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## In short

- All 13 scenes run at 60 frames a second on the laptop's integrated graphics: in ordinary windows, at 2880 × 1800, and on an emulated phone with the processor slowed four times.
- Travelling between stops averages 59.8 on desktop and 59.5 on the phone profile.
- The homepage stands complete after 0.8 MB. Every scene together takes 3.3 MB.
- Nothing on the page shifts while it loads, and memory stops growing once every scene has been seen.

## How it was measured

| | |
| --- | --- |
| Build | `next build`, then `next start`, from localhost (no CDN) |
| Browser | Chrome 159, headless, driven by Playwright |
| Machine | AMD Ryzen AI 7 350, plugged in, Windows 11, 60 Hz. The page ran on the integrated Radeon 860M, through ANGLE on Direct3D 11 |
| Phone profile | 390 × 844, pixel ratio 3, touch, processor slowed 4×. The device gets the low tier and draws 585 × 1266 pixels |
| Frames | The time between animation frames, 2.3 seconds on every scene while it plays |
| Loading | First visits with an empty cache. Slow 4G is 1.6 Mbit/s with 150 ms of delay, 3G is 700 kbit/s with 300 ms |
| Date | 24 and 25 December 2026 |

## Frame rate

| At rest, all 13 scenes | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| 1536 × 740 | 60.0 fps | 18.6 ms | 0 of 1,788 |
| 1920 × 1080 | 60.0 fps | 17.3 ms | 0 of 1,786 |
| 2880 × 1800 | 60.0 fps | 17.1 ms | 0 of 1,786 |
| 1366 × 768, processor slowed 4× | 60.0 fps | 17.3 ms | 0 of 1,790 |
| Phone profile | 60.0 fps | 17.9 ms | 0 of 1,792 |

| Travelling | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| Stop by stop, there and back, desktop | 59.8 fps | 67 ms | 2 of 1,344 |
| The same, phone profile | 59.5 fps | 50 ms | 10 of 1,350 |
| Long journeys, desktop | 59.9 fps | 50 ms | 2 of 1,101 |
| Long journeys, phone profile | 59.7 fps | 50 ms | 5 of 1,105 |

The two long frames on desktop were traced. Both are Chrome building one of its own drawing programs for the first time in an empty profile: one for a tab title too long for its tab, one for the round buttons beside the album. A browser that has drawn such things before has them stored. Those on the phone profile are the first time a stop's words are laid out.

**Headroom.** A frame costs the main thread 0.7 to 1.8 ms on desktop. Without the browser's frame limit the scenes average between 540 and 1,080 frames a second, so a frame takes 0.9 to 1.8 ms of the 16.7 available.

## What each scene draws

| Scene | Model | Draw calls | Triangles | Dots, high tier | Dots, low tier |
| --- | --- | --- | --- | --- | --- |
| Home | 176 KB | 55 | 151,000 | 394,000 | 188,000 |
| Karbon Digital | 226 KB | 131 | 119,000 | 399,000 | 190,000 |
| Kal-Polymers | 285 KB | 191 | 173,000 | 276,000 | 132,000 |
| University of Guelph | 141 KB | 68 | 52,000 | 163,000 | 77,000 |
| Code Ninjas | 160 KB | 79 | 71,000 | 149,000 | 71,000 |
| Roblox | 134 KB | 134 | 65,000 | 201,000 | 96,000 |
| Study Pet | 72 KB | 63 | 36,000 | 219,000 | 104,000 |
| Aasha | 88 KB | 66 | 41,000 | 154,000 | 73,000 |
| Chromaticity | 140 KB | 92 | 122,000 | 258,000 | 123,000 |
| GreenShift | 69 KB | 91 | 156,000 | 150,000 | 89,000 |
| This Website | 51 KB | 90 | 74,000 | 149,000 | 71,000 |
| Music | 69 KB | 28 | 61,000 | 171,000 | 91,000 |
| Contact | 98 KB, and the glass from Home | 70 | 125,000 | 212,000 | 101,000 |
| Letters | 69 KB | | | | |

Model sizes are what is downloaded. The files are compressed in the repository, so they don't depend on the host.

## Loading

| First visit | First paint | Its scene in place | All scenes ready |
| --- | --- | --- | --- |
| Homepage, desktop | 0.3 s | 0.7 s | 5.1 s |
| Any other stop, desktop | 0.1 to 0.2 s | 0.4 to 0.6 s | 3.1 s |
| Homepage, phone profile | 0.8 s | 1.4 s | 7.1 s |
| Any other stop, phone profile | 0.3 s | 1.3 to 1.6 s | 5.5 to 5.8 s |

| Slow connections, 1440 × 900 | Words can be read | Scene in place |
| --- | --- | --- |
| Homepage, slow 4G | 1.7 s | 4.7 s |
| `/karbon`, slow 4G | 0.5 s | 5.9 s |
| Homepage, 3G | 0.9 s | 11.0 s |
| `/karbon`, 3G | 0.9 s | 11.8 s |

- **On the homepage the words wait for the opening, but not for long.** On a fast connection they arrive with it, 1.1 to 1.6 s into it. If the stage is late, the stylesheet shows them without it. On 2G and 3G they don't wait at all.
- **Every other address shows its words with the first paint.** The scene builds beside them.
- **Nothing shifts.** Cumulative Layout Shift is at most 0.0003.
- **The other scenes wait their turn.** They are built one at a time, and only while nothing moves.

| Downloaded, all 13 scenes | |
| --- | --- |
| Models and HTML | 1,794 KB |
| Pictures, half of it album covers | 767 KB |
| JavaScript | 549 KB |
| Fonts | 108 KB |
| City data | 51 KB |
| CSS | 15 KB |
| **Total** | **3.3 MB** |

Of that, 0.75 to 0.85 MB arrive before the first scene stands (1.2 MB at Music, for its covers). The page needs 163 KB of the JavaScript, by Next's count. The rest is three.js and the scenes, and isn't requested when the stage can't run.

## Stalls

The longest stretch in which the main thread was busy during a first visit was 134 ms on desktop, as the homepage starts, and at most 57 ms on the other addresses. On the phone profile single tasks take 50 to 264 ms while the page starts and while the other scenes build. They don't fall into a journey, because building pauses while anything moves.

Dots are computed in web workers, and shaders are compiled in the background where the browser can do that (Chrome can, Firefox can't).

## When the machine can't keep up

Fewer pixels are drawn only if that makes frames quicker (`src/lib/stage/pace.ts`).

| Situation | What happened |
| --- | --- |
| Browser capped at 30 frames a second, as on an iPhone saving power | Full resolution all the way |
| No graphics chip at all (software rendering), phone profile | Resolution down to 55% within eight seconds, then back up to 70%, at about 43 frames a second |
| The same in a 1366 × 768 window | 70%, about 20 frames a second. Slow, but everything works |

While a case study covers the whole window, the stage doesn't draw.

## Memory

Four rounds through all 13 scenes: 852 GPU geometries, 157 textures and 73 shader programs after the first and after the fourth, 1,002 elements on the page throughout, and a JavaScript heap between 148 and 149 MB. All scenes stay loaded, so coming back to one costs nothing.

## Other browsers

Firefox 162 and WebKit 27.2, in the Windows builds that Playwright ships, were walked through all stops at 1536 × 740 and through a case study, the receipt and a turn of the sculpture.

| | Travelling | At rest |
| --- | --- | --- |
| Firefox | 60 fps, longest frame 17 ms | 60 fps, longest frame 17 ms |
| WebKit | 63 fps, 11 of 676 frames over 25 ms | 65 fps, longest frame 20 ms |

WebKit shares its engine with Safari but not Apple's graphics stack, so it says nothing about speed on an iPhone.

## Not measured

- **Real phones and tablets.** The phone profile has a phone's screen and a slowed processor, but the laptop's graphics chip, memory and cooling.
- **Safari itself,** on macOS or iOS.
- **Other graphics chips,** and displays faster than 60 Hz.
- **The deployed site.** Real networks and a CDN.
- **Long visits.** Battery drain, heat, and running unplugged.

To repeat any of this, `window.__stage.engine.stats` has the frame time, resolution and draw counts of the running page, and `?quality=low` gives a desktop the phone tier.
