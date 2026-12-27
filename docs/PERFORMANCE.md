# Performance

Every number here comes from one Windows laptop, with phones emulated on it. Read them as a baseline, not a promise. What was not measured is listed at the end.

## In short

- All 13 scenes run at 60 frames a second on the laptop's integrated graphics: in ordinary windows, at 2880 × 1800, and on an emulated phone with the processor slowed four times.
- Turning from one stop to the next averages 59.5 to 59.8 on desktop and 59.2 on the phone profile.
- The ring that a click sends through a sculpture costs no frame on desktop, not even the moment one arrives.
- On desktop the first scene stands after 0.3 to 0.8 seconds, and by then 0.8 to 1.4 MB have been downloaded. All 13 scenes together take 3.9 MB, and the second Roblox island 0.2 more once somebody goes there.
- On the phone profile the first scene takes 1.5 to 3.1 seconds, and fetched only the scenes nearby when this was measured: 1.8 to 2.3 MB. Now it fetches all of them, as a computer does.
- Memory stops growing once every scene has been seen.

## How it was measured

| | |
| --- | --- |
| Build | `next build`, then `next start`, from localhost (no CDN) |
| Browser | Chrome 159, headless, driven by Playwright |
| Machine | AMD Ryzen AI 7 350, plugged in, Windows 11, 60 Hz. The page ran on the integrated Radeon 860M, through ANGLE on Direct3D 11. The laptop was in ordinary use, with other programs open |
| Phone profile | 390 × 844, pixel ratio 3, touch, processor slowed 4×. The device gets the low tier and draws 585 × 1266 pixels |
| Frames | The time between animation frames, 2.3 seconds on every scene |
| Loading | First visits with an empty cache. Slow 4G is 1.6 Mbit/s with 150 ms of delay, 3G is 700 kbit/s with 300 ms |
| Date | 26 December 2026. Off the Clock was given its ring, the fishing and the plane a day later and measured again by itself (its own section below, its row in the table of scenes, and the sizes of the downloads) |

What depends on the processor differs by up to 1.8 times between two runs of the same thing, as the laptop speeds up and slows down. Where there were several runs, the tables have their range or the slowest one.

## Frame rate

| At rest, all 13 scenes | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| 1440 × 900 | 60.0 fps | 19 ms | 0 of 1,788 |
| 1920 × 1080 | 60.0 fps | 19 ms | 0 of 1,788 |
| 2880 × 1800 | 60.0 fps | 17 ms | 0 of 1,785 |
| Phone profile | 59.9 fps | 50 ms | 1 of 1,788 |

(On the phone profile a first run fell into a minute in which other programs were busy: 59.7 fps, 5 frames over 20 ms. The table has the second one.)

| Travelling | Average | Longest frame | Frames over 20 ms |
| --- | --- | --- | --- |
| Stop by stop, there and back, desktop | 59.5 fps | 133 ms | 3 of 1,787 |
| The same, 1366 × 768, processor slowed 4× | 57.7 fps | 83 ms | 51 of 1,762 |
| The same, phone profile | 59.2 fps | 50 ms | 23 of 1,804 |
| Long journeys, desktop | 59.5 fps | 100 ms | 2 of 1,097 |
| Long journeys, phone profile | 59.7 fps | 50 ms | 5 of 1,107 |

On desktop the few long frames are first times: a stop's words being laid out, or the second island of the Roblox scene, which is built when the visitor gets there. On the slowed profiles it is nearly always the very first frame of a journey, in which the words of the one stop make room for those of the next: it takes two frames' time instead of one.

| A click on every sculpture | Longest frame | Frames over 20 ms |
| --- | --- | --- |
| Desktop, the moment one arrives | 18 ms | 0 of 1,013 |
| Desktop, a little later | 17 ms | 0 of 994 |
| 1366 × 768, processor slowed 4×, the moment one arrives | 183 ms | 25 of 987 |
| The same, a little later | 83 ms | 16 of 996 |
| Phone profile, the moment one arrives | 250 ms | 31 of 1,006 |
| The same, a little later | 83 ms | 11 of 1,031 |

A ring bends the surfaces it passes through, so they are drawn with more triangles while it lasts: in the busiest scene 743,000 on desktop and 315,000 on the phone profile. Those surfaces are worked out a little per frame after somebody arrives. On desktop they are ready within 1.3 seconds (Roblox: 1.8), on the slowed profiles within 4.2. A ring that is wanted sooner gets more of each frame. Clicked in the very first instant, it set off after about 0.15 seconds on desktop, 0.5 on the slowed laptop and 1 on the phone profile (measured one commit earlier).

What is left of the long frames on the slowed profiles isn't the ring: on the phone it is a scene next door whose building had begun just before the tap, and Contact has some with and without a click.

**Case studies** slide in and out at 60 frames a second on desktop. The very first one in a fresh browser profile is the exception: it takes three long frames (100, 33 and 217 ms) while the browser builds what it needs to draw the panel. On the phone profile the first one has two of 217 and 233 ms, the next one 117 ms, and after that single frames of 33 to 83 ms remain.

**Headroom.** A frame costs the main thread 0.7 to 2.3 ms on desktop and 2.7 to 5.3 ms on the slowed phone profile, of the 16.7 available. The ripple, the technologies' orbits and the sculptures that follow the pointer are about 0.15 ms of that (0.5 on the slowed processor), measured in turn with the version before them (`a6f130d`). In the same comparison journeys on the slowed laptop had 10 and 21 late frames before and 42 to 51 with them, and journeys on the phone profile 19 and 23 before and 20 to 23 with them.

## Off the Clock with its ring

Three displays are always there now instead of one, so this is the scene with the most separate things in it.

| | At rest, longest frame | While the ring turns, longest frame | Frames over 20 ms | Main thread per frame |
| --- | --- | --- | --- | --- |
| 1440 × 900 | 17 ms | 17 ms | 0 of 1,050 | 1.8 ms |
| Phone profile | 17 ms | 17 ms | 0 of 1,261 | 5.3 ms |

The second row includes the island and its plane coming apart after a tap and going back together. Going to the next stop and back took 2 frames over 20 ms of 157 on the phone profile, the longest 50 ms. A first visit straight to the page has the scene in place after 1.1 to 1.5 seconds on desktop and 2.8 to 2.9 on the phone profile, assembling included; the version before took 1.1 to 1.5 and 2.7 to 2.8 when it was timed the same way on the same day.

## What each scene draws

| Scene | Its models | Draw calls | Triangles |
| --- | --- | --- | --- |
| Home | 514 KB | 53 | 181,000 |
| Karbon Digital | 226 KB | 95 | 124,000 |
| Kal-Polymers | 276 KB | 133 | 140,000 |
| University of Guelph | 155 KB | 61 | 88,000 |
| Code Ninjas | 230 KB | 59 | 73,000 |
| Roblox | 208 KB, then 223 KB for the second island | 80 | 222,000 |
| Study Pet | 32 KB | 34 | 44,000 |
| Aasha | 261 KB | 58 | 126,000 |
| Chromaticity | 81 KB | 51 | 78,000 |
| GreenShift | 145 KB | 95 | 158,000 |
| Behind the Site | 14 KB, and the dessert from Home | 40 | 190,000 |
| Off the Clock | 293 KB, and the windmill and the clouds from Roblox | 122 | 304,000 (241,000 on the phone profile) |
| Contact | 95 KB, and both models from Home | 61 | 183,000 |
| The letters of the titles | 138 KB | | |

Model sizes are what is downloaded. The files are compressed in the repository, so they don't depend on the host. A test holds them to 2.9 MB in all and 780 KB on a first visit (`tests/models.test.mjs`).

## Loading

| First visit | First paint | Its scene in place | Everything ahead is ready |
| --- | --- | --- | --- |
| Homepage, desktop | 0.6 to 0.7 s | 0.7 to 0.8 s | 6.3 to 6.4 s |
| Any other stop, desktop | 0.1 to 0.3 s | 0.3 to 0.7 s | 1.9 to 2.6 s |
| Homepage, phone profile | 1.1 to 2.0 s | 1.5 to 2.5 s | 5.0 to 6.5 s |
| Any other stop, phone profile | 0.3 to 0.6 s | 1.6 to 3.1 s | 2.6 to 5.4 s |

Two visits each to the homepage, `/karbon-digital`, `/chromaticity`, `/greenshift` and `/off-the-clock`. On the homepage the scene is ready under the dome by then. On desktop everything ahead means all 13 scenes. When the phone profile was measured it meant two stops on either side of the visitor; since then a phone builds all 13 as well, so its last column is out of date.

**The opening.** On the homepage's first visit in a tab, the words come with the opening and not with the first paint. On desktop it begins after 0.3 to 0.5 seconds, the words stand at 2.4 to 2.7 and it is over at 2.8 to 3.1 (measured with the version before; its timing hasn't changed since). When it can't begin within 2.4 seconds, the page shows itself without it. That is why a slow line has its words on the homepage later than elsewhere:

| Slow connections, 1440 × 900 | Words can be read | Scene in place |
| --- | --- | --- |
| Homepage, slow 4G | 3.4 s | 7.7 s |
| `/karbon-digital`, slow 4G | 0.5 s | 6.2 s |
| Homepage, 3G | 3.9 s | 16.1 s |
| `/karbon-digital`, 3G | 0.9 s | 12.8 s |

- **Everywhere else, words come with the first paint.** The scene builds beside them.
- **Next to nothing shifts.** Cumulative Layout Shift is 0 on every page that was measured but `/karbon-digital` on desktop, where it is 0.005. Up to 0.1 counts as good.
- **The other scenes wait their turn.** They are built one at a time, and only while nothing moves. On the homepage they also wait for the opening to end.

| Downloaded, all 13 scenes | |
| --- | --- |
| Models and HTML | 2,685 KB |
| Pictures, most of it album covers | 560 KB |
| JavaScript | 540 KB |
| Fonts | 128 KB |
| CSS | 15 KB |
| **Total** | **3.9 MB** |

The page needs 166 KB of the JavaScript, by Next's count. The rest is three.js and the scenes, and isn't requested when the stage can't run.

## Stalls

The longest stretch in which the main thread was busy during a first visit was 176 ms on the homepage and 123 to 145 ms on the other stops, on desktop. On the phone profile single tasks take 50 to 680 ms while the page starts, and up to 590 ms while the scenes nearby build. They don't fall into a journey, a ring or a technology that was clicked, because building waits while anything moves. What was under way goes on until its next break.

The longest ones contain pictures that many surfaces share and that are worked out once per visit: the block of dots (`src/lib/stage/stipple/grain.ts`, 35 ms before the slowdown), the brushwork of painted surfaces (`brush.ts`, about 80) and the wool of felt (`fibre.ts`, about 60). They are made by the first scene that needs them.

Shaders are compiled in the background where the browser can do that (Chrome can, Firefox can't).

## When the machine can't keep up

Fewer pixels are drawn only if that makes frames quicker (`src/lib/stage/pace.ts`).

| Situation | What happened |
| --- | --- |
| Browser capped at 30 frames a second, as on an iPhone saving power | Full resolution all the way |
| No graphics chip at all (software rendering), phone profile | 24 to 29 frames a second at first. Then 35 to 39 at full resolution in one run, and 54 to 60 at 55 to 70% of it in another |
| The same in a 1366 × 768 window | 55 to 85%, and 20 frames a second. Slow, but everything works |

While a case study is open the stage slows down, stops, and then isn't drawn at all.

## Memory

Four rounds through all 13 scenes: 748 GPU geometries, 83 textures and 106 shader programs after the first and after the fourth, 930 elements on the page throughout, and a JavaScript heap of 66 to 67 MB. Scenes that have been built stay loaded, so coming back to one costs nothing. The finer surfaces for the ring are given back when a visitor leaves.

With all 13 built, Chrome's graphics process holds about 940 MB, against 120 MB with an empty page. A small device used to build only the scenes nearby for that reason. It builds all of them now, because a jump to one that wasn't ready froze an iPhone's picture. An iPhone 15 Pro holds all 13 without losing the page; how much memory that takes, and how phones with less of it cope, hasn't been measured.

## Other browsers

Firefox 162 and WebKit 27.2, in the Windows builds that Playwright ships, were walked through all stops, a case study, letters and labels that were picked up, a turn of the sculpture and the ring, at 1440 × 900 and with a phone's screen. Everything worked and looked the same as in Chrome. WebKit is slower with a phone's screen: 36 to 47 frames a second with the version before this one, not measured again since. It shares its engine with Safari but not Apple's graphics stack, so that says nothing about speed on an iPhone.

## Not measured

- **Real phones and tablets, but for one.** Swipes and journeys were recorded on an iPhone 15 Pro (journeys run at 60 frames a second); the tables here were not measured on it. The phone profile has a phone's screen and a slowed processor, but the laptop's graphics chip, memory and cooling.
- **Safari itself,** on macOS or iOS.
- **Other graphics chips,** and displays faster than 60 Hz.
- **The deployed site.** Real networks and a CDN.
- **Long visits.** Battery drain, heat, and running unplugged.

To repeat any of this, `window.__stage.engine.stats` has the frame time, resolution and draw counts of the running page, and `?quality=low` gives a desktop the phone tier.
