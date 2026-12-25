'use client';

import { useState } from 'react';

/** who is told what at each level of risk, in the prototype's own words (shortened) */
const PEOPLE = ['The mother', 'Her health worker', 'The clinic'] as const;
interface Level {
  name: string;
  when: string;
  texts: [mother?: string, worker?: string, clinic?: string];
  then: string;
}
const LEVELS: Level[] = [
  { name: 'Normal', when: 'Nothing stands out.', texts: [], then: 'Nobody gets an extra text. The next check-in comes on Monday, Wednesday or Friday at eight.' },
  { name: 'Watch', when: 'A first, single sign.', texts: [undefined, 'AASHA WATCH: No action required, awareness only.'], then: 'Silence counts too: two missed check-ins in a row have the same effect.' },
  { name: 'Concern', when: 'It keeps up, or gets worse.', texts: [undefined, 'AASHA CONCERN: Please call this patient today. Reply RESPONDING to acknowledge.'], then: 'From now on there is a check-in every day.' },
  {
    name: 'Emergency',
    when: 'She has to go to a clinic now.',
    texts: [
      'Your health worker has been notified. Please stay calm and prepare to go to the health facility.',
      'AASHA EMERGENCY: Go to patient immediately. Reply RESPONDING to acknowledge.',
      'AASHA INCOMING REFERRAL: Please prepare for emergency admission.',
    ],
    then: 'All three at once. If her health worker hasn’t answered after 20 minutes, a second one gets the text.',
  },
];

export function WhoKnows() {
  const [at, setAt] = useState(3);
  const level = LEVELS[at];
  return (
    <figure className="fig wide who" data-theme="dark">
      <div className="who-levels" role="group" aria-label="Level of risk">
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
            {l.name}
          </button>
        ))}
      </div>
      <p className="who-when">{level.when}</p>
      <ul aria-live="polite">
        {PEOPLE.map((who, i) => {
          const text = level.texts[i];
          return (
            <li key={who} data-on={text ? '' : undefined}>
              <p className="who-name">
                <svg key={text ? `${at}` : 'off'} viewBox="0 0 24 40" aria-hidden="true">
                  <path d="M4 5.5h16v31H4zM16.5 5.5V1.5" />
                  <path className="who-lcd" d="M7.5 9.5h9v9h-9z" />
                  <path d="M8 23.5h.01M12 23.5h.01M16 23.5h.01M8 27.5h.01M12 27.5h.01M16 27.5h.01M8 31.5h.01M12 31.5h.01M16 31.5h.01" />
                </svg>
                {who}
              </p>
              <p key={at} className="who-text">
                {text ?? 'No text'}
              </p>
            </li>
          );
        })}
      </ul>
      <figcaption>{level.then}</figcaption>
    </figure>
  );
}
