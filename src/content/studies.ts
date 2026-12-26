/**
 * The words of the case studies. Every one has the same parts in the same
 * order (components/study/Study.tsx) and can be skimmed in half a minute; what
 * only an engineer would want to know is in `detail`, which stays closed until
 * somebody opens it. Who, when, where and the strongest result are with the
 * entry itself (stops.ts).
 *
 * Every result says what kind of result it is. A prototype is called a
 * prototype and a projection a projection, here and everywhere else.
 *
 * Sources: John's résumé and what he has written about the jobs; the code and
 * documentation of the Study Pet (a private repository, described here and
 * never quoted); the public repositories of Aasha and Chromaticity; this
 * repository.
 */

/** what has happened, and what has not (yet) */
export const HAPPENED = ['Measured', 'Deployed', 'In use', 'Tested', 'Built', 'Award'] as const;
export const NOT_YET = ['Estimated', 'Projected', 'Prototype', 'In beta'] as const;
export type Kind = (typeof HAPPENED)[number] | (typeof NOT_YET)[number];

/** a technical note: a sentence or two, or a small heading with them */
export type Note = string | { what: string; why: string };

export interface Words {
  /** two or three sentences */
  problem: string;
  /** what was made and how it works; the figure comes after it */
  built: string;
  /** two or three that mattered, each with its reason */
  decisions: { what: string; why: string }[];
  /** this site only, which is a design as well: how it was made, after why it is the way it is */
  made?: { what: string; why: string }[];
  /** for those who want to know more */
  detail: Note[];
  results: [Kind, string][];
}

export const STUDIES: Record<string, Words> = {
  karbon: {
    problem:
      'When I started, 60% of the answers were right. I traced the wrong ones back, and most led to the same place: tables and figures had been misread before the AI model saw the page. It was answering from scrambled text.',
    built:
      'I compared Google Vision, which was reading the scans, with AWS Textract, which returns a table’s rows and columns along with its words. Then I moved the platform over. I also built the retrieval in Python that searches 10,000+ scanned pages for the passages an answer needs.',
    decisions: [
      {
        what: 'Fix the step before the model',
        why: 'The wrong answers came out of the AI model, but the mistake happened earlier. A number means nothing once it has lost its row and its column, and no prompt can bring them back.',
      },
      {
        what: 'Show where it still fails',
        why: 'Some answers are still wrong, and customers need to know when to be careful. I built 19 metrics that score the answers, and a dashboard that shows enterprise customers where a model goes wrong.',
      },
      {
        what: 'Let agents take the first look at code',
        why: 'I built eight AI agents that check pull requests for security and quality problems, so reviewers have less to look for.',
      },
    ],
    detail: [
      'A question goes through four steps: Textract reads the scan, the pipeline finds the passages that matter, the AI model answers from them, and the metrics score the answer.',
      'I built 25+ REST endpoints in Flask and the React components that use them, with the product and engineering teams.',
      'I fixed 60+ defects across the React and Flask code.',
    ],
    results: [
      ['Measured', 'Correct answers went from 60% to 85%.'],
      ['Measured', 'Code reviews take 20% less time.'],
      ['In use', 'The platform processes 2,000+ documents a month.'],
    ],
  },

  kal: {
    problem:
      'Each production line reports what it is doing through its controllers. Before anyone could use a reading, it had to be checked, matched to the right line and put into a report. The reports alone took staff hours every week.',
    built:
      'Every reading is checked in Python, stored in PostgreSQL and served by Flask to dashboards I built in React. They run on 20 Raspberry Pis around the factory floor. I also automated 12+ production reports.',
    decisions: [
      {
        what: 'Check first, then show',
        why: 'People act on what a factory display says, so a wrong number is worse than a missing one. A reading that can’t be right is held back and never reaches a display.',
      },
      {
        what: 'Use one source for every number',
        why: 'The displays, the finance department and the automated reports all draw on the same data, so nobody has to ask whose number is right.',
      },
      {
        what: 'Prove the idea before proposing it',
        why: 'I trained a classifier in PyTorch that tells contaminated plastic from clean plastic. It was the evidence in a proposal for cutting waste.',
      },
    ],
    detail: [
      'The automated reports cover throughput, downtime and scrap. They are built with Excel VBA, SQL and pandas.',
      'Finance gets the data in real time. I helped the department build reports on it to analyze the market.',
    ],
    results: [
      ['Deployed', 'Live dashboards for nine production lines on 20 displays, and 12+ automated reports.'],
      ['Estimated', '10 hours of staff time saved every week.'],
      ['Prototype', 'The classifier recognizes contaminated plastic with 78% accuracy. It has not been deployed.'],
      ['Projected', '$150,000 saved a year, if the proposal is carried out.'],
    ],
  },

  'study-pet': {
    problem:
      'It started as a study timer, because I think the one in Windows is ugly. But a timer only counts minutes. It can’t tell you whether you remember anything.',
    built:
      'You give the app your PDFs, slides, notes or photos. An AI model on your own computer writes questions about them, and the pet asks one every now and then while you work. What you miss comes back sooner than what you know.',
    decisions: [
      {
        what: 'Run the AI on your own computer',
        why: 'Your notes stay private and the app works offline. It refuses to talk to a model on any other machine. The price is a small model, and small models make things up.',
      },
      {
        what: 'No source, no question',
        why: 'So every question has to come with the sentence it is based on. The app looks for that sentence in your notes, and if it isn’t there, the question is thrown away.',
      },
      {
        what: 'Write the questions ahead of time',
        why: 'A model on a laptop needs a while to write one. The app does it in the background, so nothing has to load when the pet decides to ask.',
      },
    ],
    detail: [
      'While the timer runs it asks every 9 to 21 minutes. If you are dragging the pet or have one of its windows open, it waits a minute and tries again.',
      'The text is split into passages that never cross a page, so every question can say where it came from.',
      'Scans are read with the text recognition built into Windows and macOS.',
      'The rules for when a question returns are from the same family as Anki’s (SM-2).',
      'The pet is a see-through window. Only the parts you can see catch a click.',
    ],
    results: [
      ['Tested', '15 people studied for their exams with the test build.'],
      ['Tested', '200+ automated tests run on Windows and macOS before every release.'],
      ['In beta', 'Feedback from the testers decides what I work on next.'],
    ],
  },

  aasha: {
    problem:
      'We built it for places where the clinic is far away and the internet can’t be relied on. A text message still gets through there, even to a phone with keys. So that is all a mother should need.',
    built:
      'She answers a few short questions by text. The server scores how urgent her answers look, and a health worker sees them on a dashboard that suggests whom to visit first. I led the team and built most of the dashboard: the map, the patient pages, the calendar and the data behind them.',
    decisions: [
      {
        what: 'Use text messages instead of an app',
        why: 'An app needs a smartphone and a connection. A text needs neither but has little room, so one key is enough for an answer and the next question depends on the last one. On a good day a check-in is over after three texts.',
      },
      {
        what: 'Put a guideline behind every score',
        why: 'The server looks up the passages in maternal health guidelines that fit her answers, and Claude scores them together with her history. The health worker sees the reasons and the source.',
      },
      {
        what: 'When the AI step fails, a person looks',
        why: 'The check-in then counts as a concern, and her health worker is asked to get in touch. That can mean a call nobody needed, but no check-in gets lost.',
      },
    ],
    detail: [
      'She can also answer in her own words. A smaller model works out which answer she means, and asks again if it can’t tell.',
      'Retrieval is a semantic search that returns the five closest guideline passages. Her earlier check-ins add what is normal for her.',
      'In an emergency the patient, the health worker, the transport and the clinic are all texted at the same time.',
    ],
    results: [
      ['Built', 'Text check-ins, risk scores, alerts and the dashboard, working together in one weekend.'],
      ['Prototype', 'It has only run on sample data, never with patients.'],
    ],
  },

  chromaticity: {
    problem:
      'We wanted a game that gets you off your chair. The controller in your hand can tell how fast you run on the spot. For the jump there was only a webcam, and a webcam has no idea what jumping is.',
    built:
      'I built the game and its webcam tracking, all of it in the browser. A model called MoveNet finds 17 points on your body in every picture, and my code decides from your hips when you have jumped. My teammate built the controller, an ESP32 with a motion sensor.',
    decisions: [
      {
        what: 'A jump has to look like a jump',
        why: 'My first rule was that hips going up quickly are a jump, and standing up from a squat fooled it. The final one learns how you stand, then asks for enough height, enough speed and a landing. The price is a moment of standing still before you play.',
      },
      {
        what: 'Keep the webcam on the player’s computer',
        why: 'The tracking runs in the browser with TensorFlow.js. No picture of the player is uploaded, and the game doesn’t wait for a server to notice a jump.',
      },
    ],
    detail: [
      { what: 'Controller communication', why: 'The physical controller sends running speed and aiming data to the browser over Bluetooth, 20 times a second.' },
      { what: 'Dynamic narration', why: 'The game generates commentary based on gameplay events and converts it into spoken narration. Gemini writes the lines and ElevenLabs speaks them.' },
      { what: 'Activity tracking', why: 'The game estimates calories burned and saves session information in a database, so players can review their activity.' },
    ],
    results: [
      ['Award', '3rd place at DandyHacks 2025.'],
      ['Built', 'A complete game in one weekend, by two people.'],
    ],
  },

  process: {
    problem:
      'A list of projects says what I used, not what any of it does. Some visitors have a minute and others want to see how things work. I wanted one site for both.',
    built:
      'Thirteen sculptures on one stage. Each represents something I worked on, and I used movement to explain the project wherever it made the idea easier to understand. The words beside them are ordinary text, so the facts are there before anything moves.',
    decisions: [
      {
        what: 'The title is part of the exhibit',
        why: 'I made the letters physical objects so visitors could discover that the typography was part of the experience. They tilt when you point at them and you can pick them up. A title nobody touches is still a title.',
      },
      {
        what: 'Everything stands on one platform',
        why: 'There is only one thing to learn: scroll to go on, drag to look around. The words keep their place and only the exhibit changes, so it is hard to get lost.',
      },
      {
        what: 'Black, white, silver and one green',
        why: 'With so few colours, a document scanner and a factory line look like parts of one collection. Green is kept for what is switched on or picked up, so it always means something.',
      },
      {
        what: 'Personal projects keep their own colours',
        why: 'Roblox, the Study Pet’s artwork, album covers and screenshots have colours that belong to them, so I left them alone. The sculptures about my jobs were made for this site and stay quiet.',
      },
      {
        what: 'A recruiter never has to play',
        why: 'My role, the dates and the strongest result come first. The opening takes two and a half seconds, nothing has to be solved to read on, and every project has its own address.',
      },
    ],
    made: [
      {
        what: 'The models are scripts',
        why: 'Each sculpture is a Python script that Blender runs in the background. Sizes are numbers in that file, so changing a model means editing it and building it again. The shade where parts touch is worked out there and saved with the model.',
      },
      {
        what: 'The shading is a pen drawing',
        why: 'Custom shaders turn light into dots: few where it is bright, more and larger ones where it is dark. The dots belong to the object, so they turn with it instead of sliding over the screen.',
      },
      {
        what: 'One number moves everything',
        why: 'It says how far along the row of projects you are. Sculptures, letters, colours and timeline all follow it, so scrolling back undoes exactly what scrolling did.',
      },
      {
        what: 'Touching something feels physical',
        why: 'A letter hangs from the point where you took it, falls when you let go and stays where it lands. The robot arm works out the angle of every joint from where the strawberry is.',
      },
      {
        what: 'It works without 3D',
        why: 'Pages are rendered on the server. Without WebGL a still picture takes the sculpture’s place, and anyone who asked for less motion sees everything at rest. Links, menus and case studies work with a keyboard.',
      },
    ],
    detail: [
      'On a phone the words move below the sculpture, and the camera, the labels and the letters have positions of their own.',
      'The sculpture in view loads first. The others follow while nothing is moving, and a phone fetches only the ones nearby.',
      'All models together are compressed to under 3 MB. The drawing resolution drops by itself on a slow graphics card.',
      'The wireframe on this page shows the real mesh of the homepage’s seal, with every fourth line drawn.',
    ],
    results: [
      ['Built', 'Thirteen sculptures, and the same content without any of them.'],
      ['Tested', 'Automated tests check the words, the movement and the size of every model.'],
    ],
  },
};
