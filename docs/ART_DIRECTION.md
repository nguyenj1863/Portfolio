# Art direction

What the site should look and feel like, and why. Read this before drawing something new for it.

## The idea

A small museum of odd machines. In the middle of a quiet room stands one round plate, and on it one object at a time: finely made, seriously lit, and a little absurd. A seal of whipped cream wears far too much engineering on its head so that a robot can feed it a strawberry, and all of it is done with a straight face. That is the joke.

Each object says what a job or a project was about before anybody has read a word, and answers when it is touched. The words on either side say the same thing plainly, for whoever has twenty seconds.

What the site took from its reference, and what it didn't, is in [REFERENCE.md](REFERENCE.md).

## Rules

**1. Playful is not childish.** The humour comes from treating something silly with great care. Bright colours, toys, plush and cartoon faces take it away. If a scene could hang in a classroom, it is wrong.

**2. One entry, one object.** Each has one thing that is recognised across the room: a headset, a folded figure, the CN Tower. Everything beside it is smaller and says less. If two scenes have the same silhouette, change one of them.

**3. The sculpture carries the fact.** The machine answers from the very sentence it has just read. The display names the piece that is under the camera. What a visitor sees has to be true to the project, and has to agree with itself.

**4. Taking away comes first.** Before something is added, look for what can go. No part is there because the space beside it was empty.

**5. It stands finished.** Every scene is composed for the moment when nothing happens. Some only want to be looked at: the headset, the folded figure and the landscape do one small thing now and then, by themselves. Not everything is a game.

**6. Things have weight.** Letters fall and stay where they land, paper bends without stretching, a dome is lifted by a hand that holds it. Nothing slides at a constant speed that isn't on rails or on a belt.

**7. No game has to be played.** Everything that matters is written beside the sculpture.

**8. Instructions are rare.** Three short notes for a new visitor, each gone once it is understood. No tags at the pointer and no explanations on the objects. Something that can be used looks like it.

**9. Respect the subject.** Humour is welcome at the expense of computers, never of patients, students or colleagues. Prototypes are called prototypes, and invented data looks invented.

**10. The seal belongs to the dessert.** It is at the beginning, at the end, and where the making of it is explained. It doesn't walk through the site, and nobody stands in for John. The pet belongs to its app.

**11. What is approved stays.** The Roblox islands, the Study Pet scene and the seal's shape are finished. A new idea is no reason to replace them.

## How things are drawn

| Treatment | For | Never for |
| --- | --- | --- |
| **Ink** | Almost everything: porcelain, cream, paper, satin silver, graphite | Anything meant to be read |
| **Solid** | What is pressed or carries weight: letters, labels, rubber, buttons | Large bodies, which would turn heavy |
| **Glass** | A hopper, a display | |
| **Full colour, unfiltered** | Album covers, real screenshots, screens and print | A cover or a screenshot is never dotted, tinted or filtered |
| **Felt and paint** | The Roblox islands | Everything else |

Rules for the ink:

- **Dots say how much light there is, and nothing else.** A surface in the light is plain. Dots gather where it turns away, then grow, until the deepest shade is solid black.
- Most of a sculpture is calm. If dots cover all of it evenly, the light is wrong, not the number of dots.
- Dark things are drawn the other way round: plain and dark, with light dots where they catch the light.
- A flat wall has one tone. Dots appear on it only near a corner or an edge that makes it darker.
- Metal has a highlight, a shade and few dots. It should read as satin silver, not as grey stone.
- Dots stay put on their object. They turn with it and don't shimmer when it is still.
- A label, a number or a table is drawn crisply on top.

## Colour

About four fifths of a professional scene is black, white and grey, most of the rest is metal, and one green is left for what matters: what has just been found, sent, sorted or answered. Green is never the only signal. Something also moves, is ticked or is named.

| | Dark entries | Light entries |
| --- | --- | --- |
| Ground | `#0B0D0C` | `#F4F3EF` |
| Letters and words | `#F7F7F3` | `#151715` |
| The signature green | `#16794B` | `#16794B` |
| The same green as small words | `#2F9E6B` | `#16794B` |

A label in the visitor's hand is `#16794B` on either ground, until it has settled in its place again.

Things keep a colour of their own where the colour is the thing: the Roblox islands, album covers, screenshots and the game on Chromaticity's screen, the pet, the strawberry, burnt sugar, a bronze cup. Brown wood, orange, pink and coloured accessories are not used to cheer a scene up.

The values live in `src/lib/stage/palette.ts` and at the top of `src/styles/globals.css`. Entries alternate between dark and light.

The room is thin lines on the ground colour that run toward the middle of the window. They are faint enough to lose against the artwork, and fainter still behind the words.

## Type

**On the plate:** Barlow Condensed Black, cut into solid letters that stand in a circle. White on dark, near black on light, lit so softly that a face keeps its colour. A title may be narrow, but it is never abbreviated: it says KARBON DIGITAL and UNIVERSITY OF GUELPH. The spacing is optical: an L and a Y move together, two straight stems don't.

**On the page:** Instrument Sans says things, IBM Plex Mono labels them. A column begins with a name, then role, dates and place, then one sentence. The other side has at most three short points.

One letter at a time tilts, the one under the pointer. A letter that is picked up is a solid thing with a weight, and it stays where it falls.

## Labels

The technologies behind a project are small labels with an icon and a name, at most six, the same everywhere. White on dark, near black on light, one-colour icons. They come out of the sculpture when the visitor arrives, float at a distance that leaves the silhouette free, and go back into it.

They say nothing more. What a technology was used for is in the case study.

## The entries

**01 Home.** A crème brûlée, on it a seal of whipped cream with a silver helmet, and beside it the robot arm the helmet steers. The arm feeds the seal a strawberry, once, by itself. Then the seal is content. It is what somebody should remember a day later, and its charm is in how little it does.

**02 Karbon Digital.** A machine that reads documents. A sheet is drawn past a green light, what the light finds pops up as cards, and a question brings the right card to the chute, with the sentence the answer comes from. The documents are made up.

**03 Kal-Polymers.** A sorting line that keeps its own score. A piece drops out of the hopper, the camera looks at it, the display says what it is, and the arm lifts off what isn't plastic. The camera wears a strip that says prototype, because the sorting was one.

**04 Earlier Work.**
- *University of Guelph:* a support headset, far too large, and between its ear cups the workstation it belongs to. Now and then a request comes up, somebody says what is wrong, and it is put right. The requests are made up.
- *Code Ninjas:* a ninja folded from paper that was printed with somebody's first program. It unfolds in a fixed order, as a program does what it says.
- *Roblox:* two islands of the game John began in 2017, in their own colours, with a portal between them. This scene is as he wants it.

**05 Study Pet.** Notes are open on a laptop, and the pet has climbed out of the screen to ask about them. A right answer turns green. The pet is the app's own drawing and stays flat. It is never modelled.

**06 Aasha.** A phone, and out of its glass rises the country between a home and a clinic, as an architect would build it from white card. A message crosses it as a green thread, a light goes on in the clinic, and an answer comes back. Calm on purpose: no emergencies, no jokes, no names.

**07 Chromaticity.** The controller that was built for the game, a window into the game's real level, and a wire figure in front of the camera. When the figure jumps, the runner jumps. The small cup says third, because it came third.

**08 GreenShift.** A small downtown Toronto in porcelain and graphite, with its tower, its stadium and its lake, and three ways of looking at it: trees for green space, rising blocks for rent, cranes for development. A train runs round all of it and never notices.

**09 Behind the Site.** The homepage's own sculpture four times over: as a line drawing, as its mesh, lit and shaded, and finished. A slim frame runs over it and turns one into the next, and can be held anywhere between two of them.

**10 Off the Clock.** Three stands: records, a crème brûlée, and an island out of a game. One is in the middle, the other two wait at the sides. The covers are the only strong colour in the room.

**11 Contact.** What is left of the dessert, and the bill. The strawberry has a bite out of it, the arm has nothing else to do and holds out a receipt. The receipt tears off, comes to the front and is the contact page, with working links and an address that can be copied.

## Between the entries

The plate turns, and its titles go round with it. One leaves to the left while the next comes round from the right, and for a moment both can be read. The room turns over with the plate, from dark to light or back, along an edge that never covers the letters. One step takes less than a second, and a long journey passes everything on the way.

With reduced motion the picture fades, changes and returns.

## The opening

A silver dome on a white plate. A steel hand takes it by its knob and lifts it, and there is the dessert. The lights go down, the title comes round, and the site is there. It takes two and a half seconds and has no text: a good reveal needs no announcement.
