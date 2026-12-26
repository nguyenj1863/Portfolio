/**
 * The words of the case studies. The ones about projects have the same parts in
 * the same order (components/study/Study.tsx) and can be skimmed in half a
 * minute; what only an engineer would want to know is in `detail`, which stays
 * closed until somebody opens it. The one about this website is at the end.
 * Who, when, where and the strongest result are with the entry (stops.ts).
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
};

// ---------------------------------------------------------------------------
// this website
// ---------------------------------------------------------------------------

/**
 * The case study about the site itself is about its design, so it goes from
 * one design question to the next and has no problem and no results. How it is
 * built comes last. The reasons are John's own; what it says about the site is
 * checked in tests/study.test.mjs.
 */
export interface Chapter {
  title: string;
  says: string[];
  /** what it came down to, each with its reason */
  points?: { what: string; why: string }[];
  /** what is shown after it (components/study/Site.tsx) */
  shows?: 'shade' | 'colour' | 'versions';
  detail?: Note[];
}

export const SITE: Chapter[] = [
  {
    title: 'Finding a visual identity',
    says: ['I was drawn to illustrations that look almost two-dimensional until you start moving them around. I experimented with stippled shading, solid lettering and physical objects to bring that feeling into the browser.'],
    points: [
      {
        what: 'A drawing with a back',
        why: 'From the front, a sculpture could be ink on paper: a clear silhouette, very few greys, and dots where the light doesn’t reach. Then you turn it, and the drawing has a back.',
      },
      {
        what: 'Soft things next to machines',
        why: 'Cream, paper and ceramic are drawn with dots. Silver is smooth and exact. Side by side, the cream looks softer and the machine more precise.',
      },
      {
        what: 'Titles that stand on the platform',
        why: 'Every title is made of solid letters that share the platform with the sculpture, so the typography belongs to the scene instead of lying on top of it.',
      },
    ],
    shows: 'shade',
  },
  {
    title: 'Using colour to guide attention',
    says: ['I kept most of the website monochromatic so that colour could have a purpose. Green draws attention to active controls, moving parts and details I want people to notice.'],
    points: [
      {
        what: 'Why green',
        why: 'An early homepage was a matcha set, and green was the only colour in it. The matcha went and the green stayed. I made it darker, so white text can be read on it and it sits quietly beside black and silver.',
      },
      {
        what: 'Why some things keep their own colours',
        why: 'The Roblox islands, the album covers and the game footage existed before this site, and their colours are part of them. The strawberry stays red because it is all the seal is thinking about.',
      },
    ],
    shows: 'colour',
  },
  {
    title: 'Making it personal',
    says: ['I started building games on Roblox before I was a teenager. Recreating those floating islands gave me a way to bring some of my earliest programming projects into the website I have today.'],
    points: [
      {
        what: 'Baking and engineering on one plate',
        why: 'I like baking, so the homepage is a crème brûlée. A seal made of whipped cream wears a helmet that reads its thoughts, and a robot arm follows them to a strawberry.',
      },
      {
        what: 'Music, lattes and old games',
        why: 'Both islands come from a game inspired by Gorillaz, so music was part of my work early on. Off the Clock has the rest: a crate of records, a latte, and a turtle cake that is pleased with neither.',
      },
    ],
  },
  {
    title: 'Designing for curiosity',
    says: ['I wanted people to discover interactions naturally. A letter tilts when you move over it, a technology piece changes colour when you pick it up, and the models respond when you touch them.'],
    points: [
      {
        what: 'Every object answers',
        why: 'If something has a job, a click starts it. Anywhere else, a ripple runs through the sculpture from the point you touched.',
      },
      {
        what: 'Things stay where you put them',
        why: 'You can turn a sculpture all the way round and it stays as you left it. A letter can be thrown, and stays where it lands.',
      },
      {
        what: 'Shown once, without a word',
        why: 'There used to be labels telling people what to drag. Now a thin ring lifts one letter of my name, lets go of it and disappears.',
      },
      {
        what: 'Moving on is physical too',
        why: 'Each project has its own platform. When you scroll, one swings away with its title and the next one turns in, so you feel that you have moved.',
      },
    ],
  },
  {
    title: 'How the design changed',
    says: [
      'Early versions had more moving parts, more colours and more instructions. I gradually removed distractions so the main idea behind each scene was easier to understand.',
      'One of them had wooden furniture, orange roofs, red levers and yellow switches. It looked like a box of toys, so I went back to black, white and silver and left the humour to the ideas.',
    ],
    shows: 'versions',
  },
  {
    title: 'How it is made',
    says: ['The design came first. These are the decisions that made it work in a browser.'],
    points: [
      {
        what: 'The models are scripts',
        why: 'Each sculpture is a Python script that Blender runs in the background. That is slower to start with than modelling by hand, but sizes are numbers in a file, so a change is an edit and not a new model.',
      },
      {
        what: 'The shading is a pen drawing',
        why: 'Custom shaders turn light into dots: few where it is bright, more and larger ones where it is dark. The dots belong to the object, so they turn with it instead of sliding over the screen.',
      },
      {
        what: 'The letters have weight',
        why: 'A letter hangs from the point where you took it and falls when you let go. The simulation only has to know about letters, so there is no physics engine to download.',
      },
      {
        what: 'One number moves everything',
        why: 'It says how far along the row of projects you are. Sculptures, letters, colours and timeline all follow it, so scrolling back undoes exactly what scrolling did.',
      },
      {
        what: 'It works without 3D',
        why: 'Pages are rendered on the server. Without WebGL a still picture takes the sculpture’s place, and anyone who asked for less motion sees everything at rest. Links, menus and case studies work with a keyboard.',
      },
    ],
    detail: [
      'One ray decides what you touch. It goes from the pointer into the scene, and the nearest thing it meets answers: a letter, a technology piece or a part of the sculpture. Only when there is none of these does a drag turn the whole model, so pulling a letter never moves what is behind it.',
      'On a phone the words move below the sculpture, and the camera, the technology pieces and the letters have positions of their own.',
      'The sculpture in view loads first. The others follow while nothing is moving, and a phone fetches only the ones nearby.',
      'All models together are compressed to under 3 MB. The drawing resolution drops by itself on a slow graphics card.',
      'The wireframe on this page shows the real mesh of the homepage’s seal, with every fourth line drawn. Automated tests check the words, the movement and the size of every model.',
    ],
  },
];

/** what stood on the homepage, one version after the other */
export const VERSIONS: { what: string; why: string }[] = [
  { what: 'The original site', why: 'A dark page with a drawing of me and a record player. My projects were cards in a list.' },
  { what: 'A record player in 3D', why: 'The drawing became a figure that stood in every scene, and the projects were small props on its turntable.' },
  { what: 'A matcha set', why: 'Each project got an object of its own. The homepage had a whisk, a bowl, a tin and a glass, and began to look like an advert for matcha.' },
  { what: 'A seal made of whipped cream', why: 'One dessert instead of a table full of things. It was more personal, and harder to forget.' },
  { what: 'The seal goes to work', why: 'A helmet and a robot arm made the dessert about engineering too. The glass of matcha had to go, so one idea was left.' },
];

/** the four colours of the site, and where the last one is */
export const COLOURS = [
  { name: 'Ink', hex: '#0B0D0C' },
  { name: 'Paper', hex: '#F4F3EF' },
  { name: 'Silver', hex: '#A6A8A3' },
  { name: 'Green', hex: '#16794B' },
];
export const GREEN_ON = ['The light on the seal’s helmet', 'A technology you pick up', 'The factory line being counted', 'A message on its way', 'The page you are on'];
export const OWN_COLOURS = ['A Roblox island', 'Album covers', 'Footage of Chromaticity', 'The strawberry'];
