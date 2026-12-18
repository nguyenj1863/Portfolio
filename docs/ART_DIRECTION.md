# Art direction: the record-player studio

This document records the research behind the redesign, separates what was observed from what was
assumed, and explains the concept chosen for each scene. It is a working document; sections marked
*decision* are what the build follows.

## 1. Research

### 1.1 Reference recordings (in the repo root, never committed)

| File | Identified content |
| --- | --- |
| `Screen Recording 2026-12-17 114530.mp4` (5.1 s) | Intro of andreysol.in after a reload |
| `Screen Recording 2026-12-17 115512.mp4` (31.6 s) | A full tour of andreysol.in (the brief calls it "115529") |
| `Screen Recording 2026-12-17 115717.mp4` (37.5 s) | The previous build of this site (`feat/3d-portfolio`) |
| `Screen Recording 2026-12-17 120409.mp4` (9.8 s) | The "12 Digital" scene of andreysol.in: character acting and colour use |

Frames were extracted with FFmpeg at 2–30 fps and read as contact sheets; the character was also
cropped and studied frame by frame at 15 fps.

### 1.2 Verified observations (from frames, with timestamps)

**Intro (114530).**
- 0.0–1.3 s: black page with only the top bar. There is no loader, percentage or spinner.
- 1.3–2.9 s: one luminous five-lobed knot fades in inside a faint spherical field of particles. It
  refolds continuously; the silhouette stays readable at all times.
- 2.9–3.3 s: the knot slowly shrinks, then contracts with acceleration (its size roughly halves every
  two frames from 3.33 s). At 3.53 s a single bright point holds for one frame. That held frame is the
  "tension".
- 3.57 s: release. A soft radial glow fills the screen and particles fountain upward. Shoulders form
  first, then a column above them resolves into the head (3.6–4.2 s).
- From 3.87 s: grid lines of the room fade in; extruded letters rise one at a time (about two frames
  apart, left to right), tilted at first and settling upright.
- 4.5–4.8 s: interface text and the timeline settle. The whole intro is about 3.5 s of content.

**Site tour (115512).**
- Chapters alternate light and dark. Each is a small diorama on one shared round platform, with
  the chapter name extruded along the platform's front edge.
- On a chapter change (for example 26.53 → 27.40 s), the outgoing model scatters into stipple. A
  halftone dot field sweeps in from one screen edge and flips the theme, the old name rotates away
  around the drum while the new one arrives, and the new model assembles from particles. The heading
  then types in, the paragraph fades up, and small tags fly in on curved paths. The total is about
  0.9 s.
- Orange marks one thing at a time: a brush stroke (16–20 s), a single tag that turns orange
  (19.6 s), the hammer in the character scene.
- The bottom timeline lists every stop with years; the current stop is boxed, with a progress line and
  dot. "Next: <stop> ↓" sits above it.
- The live site: one page, 9,540 px tall at a 900 px viewport (about 1.2 viewports per stop), native
  scrolling, a single canvas, `prefers-reduced-motion` CSS present, `<h3>` per stop and a
  `nav[aria-label="Career stops"]` of buttons. A plain-HTML version of the content exists (shown at
  30 s in the recording).

**Character acting (120409, 0–9.8 s).**
- A stippled toddler sits on letter blocks holding a wrench (left hand) and an orange hammer (right).
- Idle: the hammer arm swings in an arc between about −30° and +25° on a roughly 1.3 s period. The
  wrench arm moves on its own, slower rhythm, so the two never mirror.
- Occasional gags: the HTML blocks shift, tilt and settle when struck (2.4–2.8 s, 7.3–7.5 s). The
  body bobs on contact (squash), then follows through. Tags drift on slow curved paths at several
  depths and pass in front of and behind him. One tag is hit, briefly turns orange and spins away
  (5.0–5.9 s).
- Colour: 95%+ greyscale. Orange appears only on the hammer and on the tag currently being acted on.

**Previous build (115717).** The camera never moves and the character is small at the bottom left
of a fixed sidebar. Point clouds sit inside cards, with text-heavy columns and a mostly flat
composition. This matches the problems listed in the brief.

### 1.3 Other references (principles only)

- Bruno Simon's portfolio (Awwwards Site of the Year 2020): play is the navigation, yet the
  content is always one click away.
- Igloo Inc (Awwwards Site of the Year 2024, abeto): an immersive 3D experience that still scrolls
  natively.
- The Awwwards entry for Andrey Solin describes its element as "Point cloud that rebuilds into a
  new model". This is the signature to avoid copying.

### 1.4 Assumptions (not verified)

- How the reference builds its stipple, whether it uses render targets or particles for the halftone
  sweep, and how it authors its animation are inferred from frames only. No source was read.
- Frame timings come from screen recordings at 30 fps and may be off by ±1 frame.

### 1.5 What is taken, and what is not

Taken as **principles**:
- a short, continuous intro with no loader and a held moment of tension;
- one persistent stage that every chapter reuses;
- theme flips by halftone;
- monochrome with a single travelling accent;
- a timeline that shows every stop.

**Not** taken:
- the round platform with a name around its drum;
- chip-shaped tags;
- stippled scanline rendering;
- the bust;
- the text-panel layout;
- any copy, model, code or branding.

## 2. Concept (*decision*)

**Everything is pressed from the same record.** The studio's oversized turntable is the one stage.
Each section of the site is a track on the record:
- When a track changes, the deck itself transforms into that job's or project's machine.
- John, who lives behind the deck, performs in it.
- The name display on the deck's front flips to the new title.
- Particles do not scatter randomly. They are pulled into the record's groove, spiral around the
  spindle, and are pressed into the next object.

The bottom navigation is the record's progress bar, with previous and next track buttons and a
pause button that genuinely stops the record (and pauses every animation, which also covers WCAG
2.2.2).

### Palette

- Near black `#0B0B0B`, charcoal `#202020`, medium grey `#777777`, light grey `#D6D6D6`, warm
  off-white `#F3F2EE`. Orange `#FF681C` (primary) and `#FF914D` (secondary).
- 90–97% of every frame is greyscale. Orange marks one thing: the object being manipulated, the active
  mechanism, the joke, or the selected navigation item. It travels:
  1. stylus;
  2. groove ripple;
  3. playhead;
  4. the next scene's prop.
- Colour is never the only signal; the selected item is also boxed and `aria-current`.
- Chromaticity may use controlled cyan, magenta and yellow; GreenShift uses green instead of
  orange; album sleeves bring natural colour into About.
- Orange is never used for text on light backgrounds (2.7:1). Secondary text uses `#5c5c5c` on light
  and `#a3a3a3` on dark, so every text pair passes WCAG AA.

### Typography

- Archivo (UI, variable width) and IBM Plex Mono (track numbers, dates, small labels): both OFL.
- The 3D lettering is Archivo Black, extruded with bevels in Blender. It ships as meshes, so the font
  is not shipped.

### Rendering

Dimensional first:
- one key light with soft shadow maps;
- ambient occlusion baked into vertex colours;
- real bevels;
- separate materials for skin, hair, fabric, leather cushions, vinyl, satin plastic and brushed metal.

Then illustrative, on top:
- a stepped terminator that dissolves into screen-space halftone;
- rim light on dark materials;
- selective inked outlines (inverted hull) on characters and key props;
- light film grain.

With effects off (low tier or reduced motion) the scene is still lit, shadowed and outlined.

### Without WebGL

The studio can't run without WebGL 2, on a connection asking to save data, with `?nogl`, or after a
failed load. In those cases each chapter shows a still of its own scene where the studio would stand:
beside the words on a wide screen, and above the sheet on a narrow one.

Each still is one frame of the real set, held in its reduced-motion pose and drawn without the room, so
it sits on either theme. `npm run stills` re-renders them from the running dev server
(`scripts/render-stills.mjs`). It draws each set twice, over black and over white, and takes each
pixel's coverage from the difference between the two.

- **Sizes:** twelve stills, each 43–51 KB at 800 px wide and 108–130 KB at 1400 px wide.
- **Loading:** they load lazily, so a full scroll fetches about 580 KB of them. Visitors whose studio
  runs never request one (checked: zero requests across a full scroll, on desktop and on a phone).
- **Where there's no still:** the section heads, the bonus track and the record sleeves. On a phone
  these also give up the space they hold for the studio.

## 3. Scene concepts

Each scene was scored 1–5 on originality, clarity, relevance to the work, expressiveness,
animation potential, dimensionality, colour, recruiter fit and performance (max 45). The pick is
bold.

### Home: the DJ (accent: label, stylus, some notes)

| Concept | Score |
| --- | --- |
| **A. DJ behind an oversized deck: adjusts headphones, cues the tonearm, nods** | **41** |
| B. Listening room: armchair, side table, flipping records | 31 |
| C. Rides a giant record like a skateboard | 27 |

Occasional events:
- a scratch rocks the lettering backwards;
- the record runs too fast, so he slows it and glances at you;
- he lifts one ear cup and leans in;
- a note escapes and he catches it and puts it back;
- he nudges the pitch slider and the lettering bounces.

Visitors can tap the record (it scratches), the headphones (he adjusts them) or the pitch slider.
None of it is needed to navigate.

### Karbon Digital: the document factory (accent: scan beam, highlights, answer)

| Concept | Score |
| --- | --- |
| **A. Document factory: rollers feed pages under a scan beam; highlighted fragments lift out; one small answer card pops out** | **42** |
| B. Card catalogue: searches a giant drawer with a magnifier | 33 |
| C. Kitchen: documents into a blender, answer smoothie | 28 |

- Hidden detail: a gauge on the machine's side reads 85.
- Occasional event: a paper jam. He gives it a confused look, taps the housing twice, and it shudders
  and resumes.

**As built.** A separate machine on the deck did not work: John's arms reach about 0.29 m from the
shoulder, so only the back strip of the deck is within reach, and a machine there hid his hands and
torso. The turntable itself became the factory instead, which also matches "the turntable becomes
the next scene":

- **Rollers.** A feeder on the left of the plinth rolls each page onto the record, which turns slowly
  (a quarter of 33⅓) as a conveyor.
- **Scan beam.** The tonearm hovers with a scan bar on its head.
- **Highlighted fragments.** The lines that matter light up as they pass under the beam, lift off and
  stack over the spindle.
- **One answer.** The spent page spirals into the label like a groove being played. The fragments fold
  into one answer card, which pops out to John; he catches it, reads it, nods and files it.
- **Paper jam (every third page).** The page buckles into an accordion under the bar, the record
  stalls and the gauge sags. He startles, tilts his head at it, gives you a flat look, knocks twice on
  the bar and is pleased with himself.
- **The gauge.** It sits on the feeder's front face and reads 85, with a grey mark at 60 where the
  figure started.
- **Colour.** Orange moves from the label and stylus at home to the beam, the fragments and the
  answer's bar; the label goes grey and flashes when a page drains into it.

### Kal-Polymers: the factory operator (accent: helmet, lever, indicator)

| Concept | Score |
| --- | --- |
| **A. Conveyor with flakes passing a camera; small floor displays update; clipboard; an oversized lever** | **40** |
| B. Sorting pellets by hand into bins | 32 |
| C. Control room wall of nine screens | 33 |

- He wears an oversized helmet and his headphones hang around his neck.
- The camera only flags a suspicious piece. He reads the clipboard and pulls the lever himself. This
  keeps the metaphor honest, because the classifier was a prototype.

**As built.** A belt and hopper feed plastic flakes onto the record, which turns at a quarter speed as
a sorting table. A camera on a gooseneck blinks a grey box round every flake it looks at. When a piece
doesn't belong (a ribbed bottle cap, or now and then a rubber duck) the box turns orange and a "?"
hangs over it. John lifts his clipboard (the spec sheet lists FLAKE ✓, CAP ✗, DUCK ?), realises, and
yanks the oversized lever across his body. The linked gate swings over the ring and knocks the piece
into the reject bin, whose label flashes. Good flakes ride round to the sack. If he ever reaches the
lever late, the line waits for him: nothing is rejected without his hand on the lever. The small
screen shows the nine production lines. The hard hat is white (prompt 2's selective colour wins over
the earlier orange): orange travels from the camera's box to the lever knob to the bin label. The
first yank shakes the hat loose and it slides over his eyes a beat later; puffing at the brim fails
and a toss of the head pops it back, and he looks pleased with himself. After a duck he presses his
lips together, trying not to laugh, and the duck stays peeking out of the bin.

### University of Guelph: the IT firefighter (accent: phone, ticket lights, stamp)

| Concept | Score |
| --- | --- |
| **A. Help desk: printer spits tickets, he answers, types and stamps; a giant password-reset ticket** | **42** |
| B. Whack-a-mole with tickets | 30 |
| C. Air-traffic control for tickets | 29 |

When the giant password-reset ticket arrives he pauses, turns slowly to the visitor, stamps it and
carries on.

**As built.** The phone rings (orange ring arcs, the handset rattling on its cradle). John lifts the
handset on its coiled cord and tucks it against his headphone cup, head tilted into it, while the
printer turns the call into a ticket. The record carries the queue round to him and he stamps each
ticket RESOLVED in orange, with or without the phone at his ear, and flicks it onto a paper spike.
Every third call is a password reset: the call drags, his face goes flat, and the printer shudders
out a giant ticket. When it reaches him the queue stops and the ticket pops up like a sign facing
you. He turns to you, slowly, and holds the look. The stamp grows to match, slams the sign flat,
bounces the lettering and kicks the camera. He flicks it onto the spike and smiles. The monitor keeps
the queue, a typing cursor and the 4.8 / 5 satisfaction score from his résumé. A sticky note on the
bezel asks whether you tried turning it off and on again.

### Code Ninjas: the instructor (accent: blocks, loop piece)

| Concept | Score |
| --- | --- |
| **A. Two small original students build with physical code blocks; one makes an infinite loop that multiplies blocks; he removes the bad block; the student celebrates** | **41** |
| B. A dojo with belts (too close to the brand's own imagery) | 26 |
| C. Students program a robot puppet he operates | 34 |

**As built.** A small code board stands at the back of the deck, in reach of John's left hand: RUN,
then a FOREVER tile on its loop bracket with PLAY inside. One student hops onto the big run button,
which sinks and lights orange, and the program starts. The FOREVER tile lights up, each pass plays a
note off the record, and the PLAY block copies itself, doubling every pass (1, 2, 4, 8) as the record
speeds up and the pile on it rattles. The students put their hands to their cheeks. The first time,
John does a double take. He reaches over and pulls the tile, and every copy pops away. He holds the
tile up, turns it over to REPEAT 3, gives you a knowing look and slots it back with a nod. The
student runs it again: three orange notes, the record stops, both students jump and cheer, and John
claps. A few seconds later, while John looks pleased with himself, the student tiptoes back and turns
the tile to FOREVER again. He sighs, deadpan, and is quicker the next time. The students are
original: round heads, one with a bowl cut and one with two buns, and no brand imagery.

### Desktop Study Pet (accent: timer, notifications)

| Concept | Score |
| --- | --- |
| **A. He dozes at a workstation; the timer rings; he jolts up and types; notifications and a study plan slide out** | **40** |
| B. A desktop creature pokes him awake (risks resembling the third-party character) | 30 |
| C. A ticking tomato timer | 27 |

The app's mascot is a third-party character (Chiikawa, by Nagano), so it never appears.

**As built.** The record is the countdown: a ring of orange ticks round the label runs down while the
app's timer window floats beside him, racing from 25:00 to zero in about seven seconds. John types,
slows, catches himself twice and nods off with his head lolling to one side, and black Zs drift up.
The record winds down with him. At zero the window turns orange (TIME'S UP), the alarm clock on the
deck rattles and rings, the record surges and the lettering jumps. He jolts awake, eyes wide, hands
off the keys, and slaps the clock quiet. Then he types as if nothing happened, while the window turns
into a study plan ("made on this computer") and its rows tick off in orange. Halfway through he gives
you a flat look. On every second loop he only hits snooze and goes straight back to sleep, and the
clock rings again, harder. The window shows only the study tools.

### Aasha (accent: warm orange, never a joke about patients)

| Concept | Score |
| --- | --- |
| **A. A basic phone sends a text envelope that passes two lit sources (guidelines, history) and lands on a dashboard map where one home rises to the top of the visit list** | **40** |
| B. Paper planes over a village map | 35 |
| C. A balance scale weighing a message | 29 |

He is the builder adjusting the pipeline, never a patient. Any humour comes from the envelope
being too big for the slot, so he folds it neatly. All data shown is synthetic.

**As built.** A basic phone leans on a stand at the front left of the deck with one bar of signal,
which is enough for a text. It buzzes (CHECK-IN, SENDING...), squats and spits out an envelope far
bigger than itself, which arcs over, lands on the record and rides round to John. The triage box
stands at the back right, in reach of his left hand: a slot on top with an orange rim, two reading
lamps over it and two plates on the front (GUIDELINES, HISTORY). The first time, he tries the envelope
as it is. It buckles, the rim flashes, the box rattles and the record stalls. He looks at it, then at
you, folds it neatly in half, runs a finger down the crease and posts it, and the box gulps it down.
The lamps read it in turn while the record picks up, and a card (HOME n, VISIT FIRST) rises out of the
box and flies into the dashboard window behind him: that home moves to the top of the VISIT ORDER
list, a pin drops on its house, a tiny health worker walks the route from the flag at the base, and
the lettering flashes orange. On every second loop he folds it before trying. Homes are numbers, the
footer reads SYNTHETIC DEMO DATA, and there is no medical content. With reduced motion it holds one
frame: the folded envelope half in the slot, both lamps lit, the list already re-sorted and the phone
reading SENT.

### Chromaticity (accent: controlled CMY)

| Concept | Score |
| --- | --- |
| **A. Arcade cabinet with a webcam: he jumps in a sweatband, a keypoint skeleton on screen mirrors him, the game character jumps; sometimes he misses and looks embarrassed; a third-place trophy** | **42** |
| B. He is a pixel sprite inside the game | 31 |
| C. A skipping rope with a keypoint overlay | 30 |

**As built.** The record is the level: three grey platforms ride round on it with a gap between
each, and over every gap floats a crystal in cyan, magenta or yellow (the brief's CMY; the real
game's crystals are red, green and blue, so the scene never names a colour). A small block runner
stands at the front left, facing the platforms as they come. The arcade cabinet stands at the back
right where John can see it: a pixel CHROMATICITY marquee, a webcam on top whose light shows when it
is watching, and a screen redrawn at webcam frame rate with his keypoint skeleton in orange, the pose
label (STAND, CROUCH, JUMP), calories and three crystal slots. He wears a terry sweatband and bounces
on his toes with his fists up. Every jump is a real one (a crouch with the arms swung back, take-off,
a tuck, a landing), the camera notices a beat after his feet leave the floor, and the runner jumps
with him and takes the crystal at the top. On the first loop he checks his calories at the worst
moment and jumps late, and the runner walks off the edge into the pit, blinking; on the next he jumps
too early and it lands short and walks in. He looks at you (surprised and a shrug, or deadpan),
shakes out his hands, puts his fingers on the edge of the record and spins it back like a DJ, and
the runner pops out of the pit for a bigger jump. With the third crystal the colour comes back in a
sweep: the platforms, the marquee, then the third-place trophy at the left of the deck (3RD PLACE,
INTERACTIVE & ENTERTAINMENT GAME DESIGN, DANDYHACKS 2025), which hops. The record surges and winds
down while he pumps his fists, looks at the trophy and then at you, and the colour drains for the
next loop. The hidden discovery is the marquee's small print, the game's own premise: THE VILLAIN
STOLE ALL COLORS FROM THE WORLD, which is why everything around it is grey. The calories climb by a
few hundredths of a kilocalorie per jump. With reduced motion it holds one frame: John and the runner
at the top of the big jump, the last crystal just ahead of the runner's hands, two of three on the
screen.

### GreenShift Toronto (accent: green)

| Concept | Score |
| --- | --- |
| A. He rearranges roads and grows greenery | 34 (implies features the project does not have) |
| **B. Miniature, not-to-scale Toronto on a 500 m grid; he slides the four indicator levers (green space, rent, permits, data) and cells lift and shade by risk** | **40** |
| C. He waters the city | 26 |

Occasional event: a crane pops up, a cell turns high-risk, and he flags it.

**As built.** The CN Tower is the spindle, and a grey model of Toronto stands on the north half of
the record on a grid of blocks; the bare vinyl in front is Lake Ontario, with the Islands offshore.
The geography is real but not to scale: the parks follow the Don Valley, the Humber and High Park
and the Rouge; Yonge Street runs north just east of the tower; the Rogers Centre sits at its foot;
City Hall's two curved towers stand on Queen Street, where a streetcar runs (no TTC marks). Each
loop the blocks fly in from all over and sort themselves into the grid (the brief's roads
rearranging), then the buildings come up. John works a control desk at the back right of the deck:
four levers, one per real GreenShift indicator, each knob a little model of what it switches on (a
tree, a house, a crane, a bar chart). Green space: trees sprout along the ravines and the stadium
roof slides open on a green field, and the tree knob is green while he holds it, the brief's green
replacing orange. Rent: blocks rise into columns by rent pressure and their windows light. Permits:
cranes go up all over town, and on every other loop one comes up out of the desk under his resting
hand; he looks at it, looks at you, pushes it down, it springs back, and he shrugs and leaves it up.
Data: the record speeds up and its turn sweeps the grid with an orange scan, and blocks with no
data are hatched out and sink, as the real map greys out areas without data. One block is left tall,
with a crane and no trees near it; he presses the orange button and a flag goes up on it inside an
orange frame, and he gives you a smug look. Then one sweep of his hand knocks the levers back, the
crane gives in, and the city packs itself away. Every value comes from a seeded generator, no real
neighbourhood is named or scored, and the panel says so in plain text under the links. The hidden
discoveries are the stadium roof, City Hall with its streetcar, and the light blinking on the
tower's mast. With reduced motion it holds the finished reading: every lever on, the flag up, his
finger on the button. Static clusters (the tower and its fins, City Hall, the lever collars) are
merged and the blocks, windows, trees, cranes and lever shafts are instanced, which brought the
frame from 321 to 252 draw calls at 1440 × 900.

### This website (accent: label)

| Concept | Score |
| --- | --- |
| **A. A monitor shows the live homepage in miniature; the mini John waves, he waves back, the mini John scratches and he glances at you; looking closer dives back into the intro** | **41** |
| B. A drafting table | 28 |
| C. A mirror showing the old flat illustration | 33 |

The old 2D illustration appears on a sticky note on the monitor ("where it started").

**As built.** A chunky desk computer of no particular make stands on a swivel at the back right of
the deck, with a keyboard (one orange Enter key) in front of it. A second camera renders the studio
into a ring of twenty 320 × 240 targets at 30 Hz (eleven at 240 × 180 and 15 Hz on the low tier,
which touch screens and small machines get), and the
screen draws one of them under the homepage's own masthead, intro, button, nav and name. It is
rendered dark, as the introduction is, and plain (no halftone or grain, which at that size is only
noise), with the 3D lettering hidden so the name can be drawn as on the homepage. The record plays
as it does on the homepage and the camera comes in from a little to the left, so the screen faces
you when it is turned out. He types with the monitor facing him, slams Enter (the label and
stylus light up, as on the homepage) and swivels it round with a "ta-da". He peeks round to admire
it, but the feed runs 0.6 s behind: the small John is still showing it off. A double take, a
suspicious squint, a wave, the small John waving back late while he has already stopped, a deadpan
look at you. He types the fix (the screen shows the editor, the `LAG` line highlighted, then
changed to 0), hits Enter, the screen tears and catches up, and the corner stamp turns from FEED
0.6 s BEHIND to LIVE with the real frame time and draw calls. They wave in step; then the
screen's camera dives into the screen inside the screen, a tunnel of homepages, and pulls back out,
and he turns the monitor back to himself. That dive is the controlled recursive camera: the inner
screen always shows an older frame of the ring, never the one being drawn, so the recursion is
bounded by the ring and the feed rate rather than by anything the page does, and nothing renders
the site's HTML. The wave is his right hand: on the left his huge head and headphones hid it.
Hidden discoveries: the sticky note on the bezel, a doodle of the first site's illustration
(headphones, eyes shut, a turntable in his hands, "v1"); a record sticker on the computer's back;
and during the lag, each screen further in is another 0.6 s in the past. With reduced motion it
holds one frame, the monitor turned out and both Johns waving at you, and the feed updates at 4 Hz.
The feed costs about 96 draw calls a frame at 30 Hz on top of the 181 of the main pass, with
shadows reused from the main pass.

### About Me: crate digging (natural colour from album art)

| Concept | Score |
| --- | --- |
| **A. Record crates and a sleeve wall: he flips through a crate and pulls a sleeve; real covers bring the only full colour on the site; the now-playing record sits on the deck** | **40** |
| B. Jukebox | 31 |
| C. Listening armchair | 30 |

**As built.** A plastic crate of twelve records stands at the back right of the deck, in reach of
John's left hand, turned a little so you see along the row; its card reads FAVES, "do not
alphabetize". He flicks through with one finger, each record tipping over against the last while an
orange tab rides the one he is reading, stops, and pulls one up. Its back comes out first: a
tracklist, a barcode, "JN · 04" and a sticky note, "rec me something ↓", pointing down the page to
the recommendation form (the hidden discovery). He turns it round beside his face and the cover is
the first full colour in the chapter. The art comes from the same favourites list as the Favourite
records grid, shuffled; when Last.fm reports what he is playing and has art for it, the first dig
pulls that album instead. Meanwhile the record on the deck runs out: the needle lifts where it is,
the platter stops and its label goes grey. He slides the disc out, printed with the cover, looks
from it to the big record and back, a double take, and gives you a deadpan look while the sleeve
goes on show in front of the crate. Then he winds up and throws the little disc onto the deck like
a frisbee. It lands spinning on the label, wobbles and melts into it: the deck's label takes the
album art in full colour, the needle drops, the platter spins up, the lettering bounces and notes
come off the stylus. He pumps a fist, nods along with his eyes shut, then files the sleeve and the
records fall back upright. Covers load only from hosts that allow a page to use them in a texture
(Wikimedia and Last.fm's image server); anything else, such as the one cover hosted on Genius,
gets a typeset sleeve and is never requested. With reduced motion it holds one frame: the record
half out of its sleeve in his hands, its art on the label, the needle down, John delighted.

About has the longest words on the site, so its camera keeps the deck to the right of their
column, and the favourites panel is now as narrow as the about panel. From about 1580 px wide the
column stops growing while the stage keeps scaling, so the framing follows the column's measured
edge (the `panelEdge` pose field). From 1280 to 2560 px wide, the nearest line of text clears the
deck by 39–78 px. At 1440 × 900 the chapter draws 164–175 calls and about 538k triangles at 60 fps.

### Contact: the B-side (accent: label buttons)

| Concept | Score |
| --- | --- |
| **A. The tonearm reaches the run-out groove; he lifts it, flips the record to side B, and the contact links sit on the label; the request line takes song recommendations** | **39** |
| B. A mailbox | 30 |
| C. A telephone request line | 34 |

**As built.** You arrive at the end of side A, the orange label with his name and tracks 01 to 04.
The needle runs into the run-out groove and sticks there, ticking: four ticks, a gap, two, which
is HI in Morse, and each tick leaves an orange dot hanging over the record (the hidden discovery).
The label goes grey and John stops nodding, looks at the arm, gives you a deadpan look and winces.
The arm lifts and goes home by itself. He leans in, takes the record by its back edge and flicks it
over, and overdoes it: it goes straight up out of the picture and stays gone. He watches the sky,
looks at you, looks up again and braces with his hands over his headphones. It comes down still
spinning, slams onto the spindle side B up and rolls round on its edge like a coin before it lies
flat, while the lettering jumps and the camera shakes. Side B is paper where side A is orange, so
which side is up reads from across the room. Its orange SAY HI sits in the near half of the label,
where the spindle cannot stand in front of it, over the small print EMAIL, LINKEDIN, GITHUB. The
links themselves stay in the panel, where they can be read, clicked and reached by keyboard. He
presents it palm up, waves, and the needle drops on side B, which plays for longer. Turning it
back, he flips it a little too well: it turns over twice and lands B up again, a double take, and
a smaller flip puts A up. Side B is up about 11 seconds after you arrive; the whole round takes
about 35. The record in the air stands in for the deck's own: the same vinyl and label shapes, with
a label on each face carrying the art the deck's label has and will have, so the hand-over at
either end does not show (a frame diff across it finds only sub-pixel shimmer in the grooves).
Leaving mid-flight gives the deck its record back within 0.2 s, and the set is gone within 0.7 s.
With reduced motion it holds one frame: side B up and square to you, John delighted with a hand
raised.

The camera looks down more steeply than on the home page (22° against 14°) so the face of the
record shows, and it follows the column's edge on wide screens, as About's does. From 1280 to 2560 px
wide the nearest line of text (the email address, at the narrow end) clears the deck by
91–218 px. At 1440 × 900 the chapter draws 150 calls and about 529k triangles at 60 fps; in a
390 × 844 phone emulation it runs on the low tier at 60 fps.

## 4. Transitions (*decision*)

Each step of the choreography, in time order:

- **0–150 ms:** anticipation. The character glances toward the destination and the tonearm lifts.
- **100–450 ms:**
  - The record accelerates.
  - The outgoing props are pulled into the groove spiral.
  - Halftone dots grow out of the stylus, or out of a scene-specific source (the document that flies
    at the camera on Experience → Projects), and flip the theme.
- **250–700 ms:**
  - The old title tips back into the deck's slot and the new title flips up out of it with overshoot.
  - The camera glides.
- **450–1000 ms:** the next prop is pressed out of the spiral, the character lands in the new pose, and
  the panel text settles in a stagger.

Every channel is a spring or a time function of its own target, so a new navigation retargets from
the current state. Rapid and reverse navigation never snaps or queues. Reduced motion replaces all of
this with a 200 ms crossfade.

**As built (home → Karbon).**

- **Anticipation (160 ms).** The record surges five times faster and its vinyl prints as halftone.
- **The wipe (800 ms).** The frame is frozen and dissolved by a ring of halftone dots travelling out
  from the record centre. Each pixel takes about a quarter of the wipe, and the ring reaches the
  farthest corner exactly at the end.
- **Under the wipe.** The theme turns, the lettering flips, the camera glides, and the scene's pieces
  spring up out of the deck in a ripple from the record. On leave they sink back from the outside in.
- **Interruptions.** A new request during the anticipation retargets it, and asking for the current
  chapter cancels it.

**As built (between the sides, and between projects).**

- **Experience ↔ Projects: the page.**
  - After the same anticipation, a card lifts off the record and flies at the camera (300 ms,
    accelerating).
  - It holds over the whole screen for 80 ms while the chapter changes underneath, then tumbles away
    up and to the left (360 ms).
  - It is the tracklist of the side it brings (side A's jobs or side B's projects, from the content),
    in the light or dark of the chapter it lands on and cut to the screen's shape. Its list keeps
    clear of the page text, so the chapter's words land on blank card.
  - Until it covers the screen, a new request retargets it, and it is reprinted if the side or the
    theme changes.
- **Project → project: the sleeve.**
  - The next project's sleeve, printed with its title and track, slides across the frame with its
    record trailing out of it (800 ms).
  - An edge wipe keeps the old frame ahead of the sleeve; behind it the new scene is already in its
    own light or dark.
  - Going forward it crosses left to right, so the side with the page text turns over first; going
    back, it crosses right to left.
  - On a phone held upright it is 72% of the screen's width instead of its full height, and the seam
    shows above and below it.
  - A crossing sleeve finishes before the next transition starts, so scrolling fast through several
    projects can land up to one crossing late. This is the one place the "never queues" rule above
    gives way.
- **Both.**
  - They are drawn in a foreground pass after the frame, placed from the lens after the camera moves
    each frame, and step on the studio's clock.
  - Totals, anticipation included: page 900 ms, sleeve 960 ms.
  - Reduced motion keeps the crossfade.
  - When the visitor has paused the animation, navigation cuts straight to the chapter. Before, the
    scene did not change at all while paused.

## 5. Intro (*decision*)

The intro is 5 s, one continuous choreography, evaluated as a pure function of time so it can be
skipped at any frame:

- **A, 0–0.5 s:** near-black screen with the bar, links and a faint grid. A soft white cluster sits at
  the centre.
- **B, 0.5–2.5 s:** a ribbon of particles follows a torus knot whose lobes breathe and
  periodically flatten towards a record groove spiral. It sits inside a faint particle sphere and
  depth controls brightness.
- **C, 2.5–3.0 s:** accelerating contraction, then a three-frame hold with a slight tremor.
- **D, 3.0–3.8 s:** release onto sampled surface points of the final character and deck, in order:
  1. silhouette;
  2. head;
  3. hair;
  4. headphones;
  5. face;
  6. clothing;
  7. arms and hands;
  8. turntable;
  9. lettering slot.

  Each part materialises through a noise dissolve as its particles land. There is no crossfade.
- **E, 3.4–4.2 s:** the grid grows from the centre into floor, walls and ceiling; the camera arrives;
  shadows fade in.
- **F, 3.7–4.5 s:** letters rise out of the slot, rotated at first, then overshoot and settle; each
  lands with a small bump.
- **G, 4.0–4.8 s:** he adjusts his headphones and cues the tonearm. The record spins up and the label
  turns orange, the first colour on the page. Nodding begins.
- **H, 4.2–5.0 s:** intro text, nav and playhead settle.

Rules:
- The intro plays once per session.
- Deep links, internal navigation and reduced motion skip it.
- Any key, click, scroll or the Skip button finishes it.
- "Replay intro" sits in the footer.
- Particle count scales with the device tier.
- No sound plays, ever, unless the visitor asks.
