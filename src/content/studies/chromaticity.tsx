import { Facts, Part } from '@/components/study/blocks';
import { Clip } from '@/components/study/Clip';
import { JumpLab } from '@/components/study/JumpLab';

/**
 * Sources: the public repository (github.com/nguyenj1863/Chromaticity) as it
 * was at the end of the hackathon, and John's résumé. The pictures and the
 * recording are of the game itself.
 */
const IMG = '/images/studies/';

export default function Chromaticity() {
  return (
    <>
      <Facts
        of={[
          ['Result', '3rd place, DandyHacks 2025'],
          ['Category', 'Interactive and Entertainment Game Design'],
          ['When', '14 to 16 November 2025'],
          ['Team', 'Two'],
        ]}
      />

      <figure className="fig wide game">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${IMG}chromaticity-title.webp`} width={1800} height={960} alt="The title screen of Chromaticity, its name in coloured pixels on black, with the choices Solo, Multiplayer and Analytics." />
        <Clip src={`${IMG}chromaticity.mp4`} poster={`${IMG}chromaticity-play.webp`} w={400} h={266} label="A blocky figure moves through a grey world. In the corner, the webcam picture of the player with the tracked joints drawn on it." />
        <figcaption>The title screen, and a few seconds of the game. The corner shows what the webcam sees.</figcaption>
      </figure>

      <Part title="Bring the colours back">
        <p>Somebody has stolen every colour in the world. It’s all “grey like downtown in February”, says the narrator, who is from Toronto. You run through it to find three crystals, and one of them only shows up after you’ve shot a target.</p>
        <p>You play with your whole body. You run on the spot with the controller in your hand, you aim with it, and to get your character off the ground you have to jump.</p>
      </Part>

      <div className="built">
        <section>
          <h2>What I built</h2>
          <ul className="list">
            <li>The game: its world, physics, crystals and targets, running in the browser.</li>
            <li>The webcam tracking, and the rule that decides what counts as a jump.</li>
            <li>The step from the controller’s readings to a character that runs.</li>
            <li>The narrator. Gemini writes the lines and ElevenLabs says them.</li>
          </ul>
        </section>
        <section>
          <h2>What my teammate built</h2>
          <ul className="list">
            <li>The controller: an ESP32 with a motion sensor, two buttons and a small screen.</li>
            <li>What it sends: how fast you run and where you aim, over Bluetooth, 20 times a second.</li>
          </ul>
        </section>
      </div>

      <Part title="When is it a jump?">
        <p>A webcam has no idea what jumping is. A model called MoveNet finds 17 points on your body in every picture, from your nose to your ankles. What they mean is up to the game.</p>
        <p>My first version said: if the hips go up quickly, it’s a jump. The one we handed in learns how you stand first. Then the hips have to get higher than that, fast enough, and you have to stand again before the next jump counts.</p>
      </Part>
      <JumpLab />

      <Part title="The last thing I fixed">
        <p>That rule went in on Saturday afternoon and changed until Sunday at 11:17, in the last commit of the weekend. Crouching was a move too, for 85 minutes. Then I took it out and went back to the jump.</p>
      </Part>

      <Part title="It counts the calories">
        <p>The game estimates what you burn while you play and keeps every session in a database, so you can look back at them. The small screen on the controller shows the number as you go.</p>
      </Part>
    </>
  );
}
