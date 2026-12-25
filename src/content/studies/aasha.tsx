import { Facts, Part } from '@/components/study/blocks';
import { CheckIn } from '@/components/study/CheckIn';
import { Shot } from '@/components/study/Shot';
import { WhoKnows } from '@/components/study/WhoKnows';

/**
 * Sources: the public repository (github.com/arjunmenon17/Aasha) and John's
 * résumé. The people in the screenshots are sample data that came with the
 * prototype. Nothing on this page assesses anyone's health.
 */
export default function Aasha() {
  return (
    <>
      <Facts
        of={[
          ['Role', 'Team lead, team of four'],
          ['When', '13 to 15 March 2026'],
          ['Where', 'GenAI Genesis, Toronto'],
          ['What', 'Hackathon prototype'],
        ]}
      />

      <Part title="Why text messages">
        <p>We built Aasha for places where the clinic is far away and the internet can’t be relied on. A text message still gets through there, even on a phone with keys. So a mother needs nothing else, and one key is enough to reply.</p>
      </Part>

      <CheckIn />

      <Part title="Three texts on a good day">
        <p>The next question depends on the last answer. If she feels well, the check-in is over after three texts. If not, it asks where it hurts, how badly and for how long.</p>
        <p>She can also write back in her own words. A small AI model works out which of the answers she means, and if it can’t tell, it asks again.</p>
      </Part>

      <Part title="A guideline behind every score">
        <p>When a check-in is done, the server looks up the passages in the maternal health guidelines that fit her answers. Claude gets those together with her history, and says how urgent it looks and why.</p>
        <p>If that step fails, the check-in isn’t dropped. It counts as a concern, and her health worker is asked to get in touch. When the AI has no answer, a person looks.</p>
      </Part>

      <WhoKnows />

      <Part title="A day’s work on one map">
        <p>Health workers follow all of this on a dashboard. It puts the most urgent patients first and suggests an order to visit them in, by risk and by distance.</p>
      </Part>
      <div className="shots">
        <Shot className="shot-big" src="/images/studies/aasha-map.webp" w={1800} h={966} alt="A map with numbered stops joined by a dashed line. Beside it is the visit order: five patients, each marked as an emergency or a concern, about 5.6 kilometres in all.">
          The visit route. All patients in these pictures are made up.
        </Shot>
        <Shot src="/images/studies/aasha-patient.webp" w={1500} h={857} alt="The page of one patient: an active emergency with a button to resolve it, her details, and a chart of her symptoms over three check-ins.">
          One patient, with her symptoms over time.
        </Shot>
        <Shot src="/images/studies/aasha-calendar.webp" w={1500} h={857} alt="A calendar for March 2026 with a form to add an appointment for a patient.">
          The calendar for planning visits.
        </Shot>
      </div>

      <Part title="What I did">
        <p>I led the team and built most of the dashboard:</p>
        <ul className="list">
          <li>The map and its visit route, the calendar with its schedule, and the list that puts urgent patients first.</li>
          <li>The patient page, the risk chart, sign-in and the public pages.</li>
          <li>Moving everything onto one database, and the sample data in it.</li>
        </ul>
      </Part>
    </>
  );
}
