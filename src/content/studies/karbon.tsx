import { Facts, Part } from '@/components/study/blocks';
import { Hundred } from '@/components/study/Hundred';
import { ScanTable } from '@/components/study/ScanTable';

/**
 * Sources: John's résumé and what he has written about the job. The invoice is
 * made up; nothing here shows Karbon Digital's documents, customers or screens.
 */
export default function Karbon() {
  return (
    <>
      <Facts
        of={[
          ['Role', 'AI Engineer'],
          ['When', 'May to August 2026'],
          ['Where', 'Karbon Digital, Toronto'],
        ]}
      />
      <Hundred before={60} after={85} what="of questions answered correctly" />

      <Part title="The AI wasn’t the problem">
        <p>The platform processes 2,000+ documents a month, and people ask it questions about them. When I started, 60% of the answers were right.</p>
        <p>I traced the wrong ones back, and most of them led to the same place. A scan is a picture. Before the AI can use it, another system has to turn it into text, and that one was misreading tables and figures. The AI was giving sensible answers to scrambled text.</p>
      </Part>

      <ScanTable />

      <Part title="Reading a table as a table">
        <p>All the words can be right and the answer still wrong, because a number means nothing without its row and its column.</p>
        <p>The platform was reading its scans with Google Vision. I compared that with AWS Textract, which returns the rows and columns along with the words, and moved the platform over to it. Accuracy went from 60% to 85%.</p>
      </Part>

      <ol className="steps">
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M10 5h20l8 8v30H10z" />
            <path d="M16 20h16M16 27h16M16 34h16M24 20v14" className="hi" />
          </svg>
          <h3>Read</h3>
          <p>Textract turns a scan into text, tables and figures.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M7 10h22M7 18h12M7 26h10M7 34h14" />
            <path d="M30 18a9.5 9.5 0 100 19 9.5 9.5 0 000-19zM37 34.5l6 6" className="hi" />
          </svg>
          <h3>Find</h3>
          <p>A Python pipeline searches 10,000+ scanned pages for the passages that matter.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M6 8h36v25H22l-9 8v-8H6z" />
            <path d="M14 17h20M14 24h12" className="hi" />
          </svg>
          <h3>Answer</h3>
          <p>The AI answers the question from what was found.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M8 7h32v34H8z" />
            <path d="M14 17l3 3 5-6M14 31l3 3 5-6M28 17h6M28 31h6" className="hi" />
          </svg>
          <h3>Check</h3>
          <p>19 metrics score the answer, and a dashboard shows where a model goes wrong.</p>
        </li>
      </ol>

      <Part title="85% is not 100%">
        <p>Some answers are still wrong, and a customer has to know when to be careful. I built the 19 metrics that evaluate the AI and the dashboard that shows enterprise customers exactly where a model fails.</p>
      </Part>

      <Part title="The rest of the job">
        <ul className="list">
          <li>25+ REST endpoints in Flask and the React components that use them, built with the product and engineering teams.</li>
          <li>Eight AI agents that check pull requests for security and quality problems. Reviews now take 20% less time.</li>
          <li>60+ defects fixed across the React and Flask code.</li>
        </ul>
      </Part>

      <Part title="What stuck with me">
        <p>Find the real cause of a problem before trying to fix it. The wrong answers came out of the AI. The fix was one step earlier, in how the page was read.</p>
      </Part>
    </>
  );
}
