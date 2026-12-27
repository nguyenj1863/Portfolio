# Art direction

What the site should look and feel like, and why. Read this before drawing something new for it.

## The idea

A small museum of odd machines. In the middle of a quiet room stands one round plate, and on it one object at a time: finely made, seriously lit, and a little absurd. A seal of whipped cream wears far too much engineering on its head so that a robot can feed it a strawberry, and all of it is done with a straight face. That is the joke.

Each object says what a job or a project was about before anybody has read a word, and answers when it is touched. The words on either side say the same thing plainly, for whoever has twenty seconds.

What the site took from its reference, and what it didn't, is in [REFERENCE.md](REFERENCE.md).

## Rules

**1. Playful is not childish.** The humour comes from treating something silly with great care. Bright colours, toys, plush and cartoon faces take it away. If a scene could hang in a classroom, it is wrong.

**2. One entry, one object.** Each has one thing that is recognised across the room: a computer with a hole in it, a folded figure, the CN Tower. Everything beside it is smaller and says less. If two scenes have the same silhouette, change one of them.

**3. The sculpture carries the fact.** The machine answers from the very sentence it has just read. The display names the piece that is under the camera. What a visitor sees has to be true to the project, and has to agree with itself.

**4. Taking away comes first.** Before something is added, look for what can go. No part is there because the space beside it was empty.

**5. It stands finished.** Every scene is composed for the moment when nothing happens. Some only want to be looked at: the computer, the folded figure and the landscape do one small thing now and then, by themselves. Not everything is a game.

**6. Things have weight.** Letters fall and stay where they land, paper bends without stretching, a dome is lifted by a hand that holds it. Nothing slides at a constant speed that isn't on rails or on a belt.

**7. No game has to be played.** Everything that matters is written beside the sculpture.

**8. Instructions are rare.** A thin ring lifts one letter once, and one short note says that there is more below. No tags at the pointer and no explanations on the objects. Something that can be used looks like it.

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

A technology that is pressed or carried is `#16794B` on either ground, until it has settled in its place again.

Things keep a colour of their own where the colour is the thing: the Roblox islands, album covers, screenshots and the game on Chromaticity's screen, the pet, the strawberry, burnt sugar, a bronze cup. Brown wood, orange, pink and coloured accessories are not used to cheer a scene up.

The values live in `src/lib/stage/palette.ts` and at the top of `src/styles/globals.css`. Entries alternate between dark and light.

The room is thin lines on the ground colour that run toward the middle of the window. They are faint enough to lose against the artwork, and fainter still behind the words.

## Type

**On the plate:** Barlow Condensed Black, cut into solid letters that stand in a circle. White on dark, near black on light, lit so softly that a face keeps its colour. A title may be narrow, but it is never abbreviated: it says KARBON DIGITAL and UNIVERSITY OF GUELPH. The spacing is optical: an L and a Y move together, two straight stems don't.

**On the page:** Archivo says things, JetBrains Mono labels them, as on the reference. Names are set in Archivo's heavy narrow cut, which goes with the letters on the plate. A column begins with a name, then role, dates and place, then one sentence. The other side has at most three short points.

The words keep their voice down. On a laptop their text is 15 to 16 pixels high, the sentence under a name 20, labels and bars 12 to 13, and only the names are large. They hardly grow with the window: what a large screen has to give goes to the sculpture.

One letter at a time tilts, the one under the pointer. A letter that is picked up is a solid thing with a weight, and it stays where it falls.

## Technologies

The technologies behind a project are small integrated circuits with an icon and a name on them, at most six, the same everywhere: a slim housing, bent contacts along both sides. White on dark, near black on light, one-colour icons. They come out of the sculpture when the visitor arrives, go round slowly on orbits that never meet, leave the silhouette free, and go back into it.

They say nothing more. What a technology was used for is in the case study.

## What a click does

It is answered where it lands and nowhere else.

- **On a sculpture** a ripple runs out from the place that was touched, like a stone in water, and is gone within a second. The figure stays where it is and looks as it did.
- **On something with a job of its own**, a key, a card or a cover, it does that job and there is no ripple.
- **On a technology:** it tips back until its contacts point at the viewer, comes a little nearer, and returns the way it went. It never goes all the way round.
- **On the empty room:** nothing.

## The entries

**01 Home.** A crème brûlée, on it a seal of whipped cream with a silver helmet, and beside it the robot arm the helmet steers. The arm feeds the seal a strawberry, once, by itself. It misses, thinks about it, and gets it right the second time. Then the seal is content. It is what somebody should remember a day later, and its charm is in how little it does. It is seen from a little above, because what is good about a crème brûlée is on top.

**02 Karbon Digital.** A machine that reads documents. A sheet is drawn past a green light, what the light finds pops up as cards, and a question brings the right card to the chute, with the sentence the answer comes from. The documents are made up.

**03 Kal-Polymers.** A sorting line that keeps its own score. A piece drops out of the hopper, the camera looks at it, the display says what it is, and the arm lifts off what isn't plastic. The camera wears a strip that says prototype, because the sorting was one.

**04 Earlier Work.**
- *University of Guelph:* a desktop computer with a hole in its screen that is deeper than the computer is thick. What doesn't work hangs in the air beside it: a padlock that won't open, a knotted cable, a broken Wi-Fi sign. One after the other goes in at the front and comes out at the back put right. The joke is about computers and not about anybody who called.
- *Code Ninjas:* a ninja folded from paper that was printed with somebody's first program. It unfolds in a fixed order, as a program does what it says.
- *Roblox:* two islands of the game John began in 2017, in their own colours, with a portal between them. This scene is as he wants it.

**05 Study Pet.** Notes are open on a laptop, and the pet has climbed out of the screen to ask about them. A right answer turns green. The pet is the app's own drawing and stays flat. It is never modelled.

**06 Aasha.** A phone, and out of its glass rises the country between a home and a clinic, as an architect would build it from white card. Beside the houses stands a pregnant woman, simplified like the figures in such a model and taller than its houses would have her, and writes a message. It crosses the river as a green thread, a light goes on in the clinic, and an answer comes back. Calm on purpose: no emergencies, no jokes, no names.

**07 Chromaticity.** The controller that was built for the game, a window into the game's real level, and a wire figure in front of the camera. While the figure runs, the runner runs; it raises its arm, and the controller fires; it jumps, and the runner jumps the gap. One lap shows all of it and ends as it began. A readout in the corner counts the calories the game estimates. The small cup says third, because it came third.

**08 GreenShift.** A small downtown Toronto in porcelain and graphite, with its tower, its stadium and its lake, and three ways of looking at it: trees for green space, rising blocks for rent, cranes for development. A train runs round all of it and never notices.

**09 Behind the Site.** The homepage's own sculpture four times over: as a line drawing, as its mesh, lit and shaded, and finished. A slim frame runs over it and turns one into the next, and can be held anywhere between two of them.

**10 Off the Clock.** Three small displays on one plate: a crate of records, a turtle that sits on a cake and fishes marshmallows out of a latte, and an island out of a game with a black plane flying round it. The chosen one stands in front, the other two small behind it on either side, and the plate's ring turns when another one is chosen. The two at the side only just move, so that the one in front has the stage. This is the one page where things may be exaggerated: the turtle takes its fishing far too seriously, and the plane shows off.

**11 Contact.** What is left of the dessert, and the bill. The strawberry has a bite out of it, the arm has nothing else to do and holds out a receipt: one crème brûlée, and the same amount taken off again for the seal's approval. The receipt tears off, comes to the front and is the contact page, with working links and an address that can be copied.

## Between the entries

The plate turns, and its titles go round with it. One leaves to the left while the next comes round from the right, and for a moment both can be read. The room turns over with the plate, from dark to light or back, along an edge that never covers the letters. One step takes less than a second, and a long journey passes everything on the way.

With reduced motion the picture fades, changes and returns.

## The opening

A silver dome on a white plate. A steel hand takes it by its knob and lifts it, and there is the dessert. The lights go down, the title comes round, and the site is there. It takes two and a half seconds and has no text: a good reveal needs no announcement.
