import { Facts, Part } from '@/components/study/blocks';
import { CheckIns } from '@/components/study/CheckIns';
import { Evidence } from '@/components/study/Evidence';
import { PetDesk } from '@/components/study/PetDesk';
import { Reviews } from '@/components/study/Reviews';

/**
 * Sources: the app's own README, documentation and code (a private repository,
 * so it is described here and not quoted or linked). The windows are rendered
 * by the app itself, with sample notes in them.
 */
export default function StudyPet() {
  return (
    <>
      <Facts
        of={[
          ['What', 'An app for Windows and macOS'],
          ['Since', 'September 2026'],
          ['Written in', 'C++20 and Qt 6'],
          ['Testers', '15'],
        ]}
      />

      <PetDesk />

      <Part title="It started as a timer">
        <p>I had a train to catch in a few hours and wanted to get some work in first. Windows’ alarm app is ugly, so I made a pet that keeps track of the time instead. Then I taught it to ask questions.</p>
      </Part>

      <Part title="It asks when you’re not ready">
        <p>If you know when a question is coming, you get ready for it. So the pet picks its own moment. While the study timer runs it asks about every 15 minutes: sometimes after nine, sometimes after 21. If you’re dragging it around or have one of its windows open, it waits a minute and tries again.</p>
      </Part>
      <CheckIns />

      <Part title="From your notes to a question">
        <p>You give it whatever you’re studying from. It writes the questions ahead of time, so nothing has to load when the pet decides to ask.</p>
      </Part>
      <ol className="steps">
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M14 11V5h26v30h-6M8 11h26v32H8z" />
            <path d="M14 19h14M14 26h14M14 33h8" className="hi" />
          </svg>
          <h3>Read</h3>
          <p>PDFs, slides, text files and photos. Scans go through the text recognition built into Windows or macOS.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M8 5h32v10H8zM8 33h32v10H8z" />
            <path d="M8 19h32v10H8zM15 24h16" className="hi" />
          </svg>
          <h3>Split</h3>
          <p>Short passages that never cross a page, so every question can say where it came from.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M6 6h36v28H27l-7 8v-8H6z" />
            <path d="M19.5 16c0-6 9-6 9-.6 0 3.6-4.5 3.8-4.5 7.2M24 27.6v.2" className="hi" />
          </svg>
          <h3>Write</h3>
          <p>An AI model on your own computer turns a passage into one question.</p>
        </li>
        <li>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M40 25v18H8V5h22M14 14h12M14 34h20" />
            <path d="M14 24h9M28 17l6 6L45 8" className="hi" />
          </svg>
          <h3>Check</h3>
          <p>A question that can’t be traced back to your notes is thrown away.</p>
        </li>
      </ol>

      <Part title="No source, no question">
        <p>A model small enough to run on a laptop makes things up. So every question has to come with the sentence it is based on, copied word for word, and the app looks for that sentence in your notes.</p>
      </Part>
      <Evidence />

      <Part title="Miss one and it comes back">
        <p>You say how well you knew the answer, and the app decides when to ask again. What you know well stays away for longer and longer. The rules are from the same family as Anki’s.</p>
      </Part>
      <Reviews />

      <Part title="A polite guest on your desktop">
        <p>The pet is a see-through window without a frame. Only the parts you can see catch a click, so whatever is behind it still works. You can send it behind all your other windows, and it stays there even when Windows restarts its desktop.</p>
        <p>The code that moves it only runs while it walks. The AI model runs on your computer too: the app refuses to talk to one anywhere else, and it doesn’t collect anything about what you study.</p>
      </Part>

      <Part title="Tested by 15 people and 200+ tests">
        <p>15 users studied for exams with the test build. I ask them for feedback regularly, and that decides what I fix next.</p>
        <p>Everything except the launcher is one library, shared by the app and its automated tests. Each release is built and tested on Windows and on both kinds of Mac, and the Windows installer goes through a fresh install, an upgrade and an uninstall before anyone gets it.</p>
      </Part>
    </>
  );
}
