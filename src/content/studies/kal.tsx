import { Facts, Numbers, Part } from '@/components/study/blocks';
import { Flakes } from '@/components/study/Flakes';
import { LineFlow } from '@/components/study/LineFlow';

/**
 * Sources: John's résumé, his brief and what he has written about the job. The
 * readings are samples. The classifier was a prototype and the saving a
 * projection in a proposal: it says so wherever they come up.
 */
export default function Kal() {
  return (
    <>
      <Facts
        of={[
          ['Role', 'Software Engineer'],
          ['When', 'September to December 2025'],
          ['Where', 'Kal-Polymers, Mississauga'],
        ]}
      />
      <Numbers
        of={[
          ['9', 'production lines'],
          ['20', 'factory displays'],
          ['200+', 'workers who read them'],
          ['12+', 'production reports automated'],
        ]}
      />

      <Part title="Plenty of numbers, no easy way to use them">
        <p>The machines on every line report what they are doing through their controllers (PLCs). Before anyone could use a reading, it had to be checked, matched to the right line and turned into a report.</p>
      </Part>

      <LineFlow />

      <Part title="Check first, then show">
        <p>People act on what a factory display says, so a wrong number is worse than a missing one. Every reading goes through checks in Python before it gets near a dashboard. That way bad data never ends up in front of 200+ workers.</p>
        <p>What passes is stored in PostgreSQL. Flask serves it to dashboards I built in React, which run on 20 Raspberry Pis around the floor.</p>
      </Part>

      <Part title="One set of numbers for everyone">
        <p>The finance department got the same data in real time, and I helped it build reports to analyze the market.</p>
        <p>I also automated 12+ production reports on throughput, downtime and scrap with Excel VBA, SQL and pandas. That saves staff an estimated 10 hours a week.</p>
      </Part>

      <Part title="A prototype that spots contaminated plastic">
        <p>I trained a classifier in PyTorch to tell clean plastic from contaminated. It gets 78 pieces out of 100 right.</p>
        <Flakes right={78} />
        <p>It stayed a prototype. It was there to back a proposal for cutting waste, with projected savings of $150,000 a year.</p>
      </Part>
    </>
  );
}
