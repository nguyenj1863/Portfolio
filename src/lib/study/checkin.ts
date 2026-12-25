/**
 * The questions of one check-in, as the Aasha prototype asks them: each reply
 * is a number and decides what comes next. Somebody who feels well answers
 * three texts; somebody who doesn't is asked about more.
 */
export interface Question {
  id: string;
  /** what the reply is about, for the record */
  name: string;
  ask: string;
  /** what 1, 2, 3 … mean, and how the record puts it */
  options: { say: string; note: string }[];
}

const q = (id: string, name: string, ask: string, ...options: [say: string, note: string][]): Question => ({ id, name, ask, options: options.map(([say, note]) => ({ say, note })) });

export const QUESTIONS: Question[] = [
  q('feeling', 'Feeling', 'Hi, it’s time for your health check-in! How are you feeling today?', ['Good', 'Good'], ['Not great', 'Not great'], ['Unwell', 'Unwell']),
  q('headache', 'Headache', 'Have you had any headaches?', ['No headache', 'None'], ['Mild headache', 'Mild'], ['Severe headache', 'Severe']),
  q('lasted', 'How long', 'How long has the headache lasted?', ['Less than 1 day', 'Less than a day'], ['1-2 days', '1 to 2 days'], ['More than 2 days', 'More than 2 days']),
  q('vision', 'Vision', 'Any changes in your vision?', ['Vision is normal', 'Normal'], ['Blurry vision', 'Blurry'], ['Seeing spots or flashing lights', 'Spots or flashes']),
  q('swelling', 'Swelling', 'Do you have any swelling?', ['No swelling', 'None'], ['Ankles only (normal)', 'Ankles only'], ['Face and hands', 'Face and hands'], ['Face, hands, and ankles', 'Face, hands, ankles']),
  q('pain', 'Belly pain', 'Any abdominal or belly pain?', ['No pain', 'None'], ['Mild discomfort', 'Mild'], ['Upper belly pain (under ribs)', 'Upper belly'], ['Severe pain', 'Severe']),
  q('baby', 'Baby moving', 'How is your baby moving?', ['Moving normally', 'Normally'], ['Moving less than usual', 'Less than usual'], ['Not felt any movement today', 'Not today']),
  q('fever', 'Fever', 'Do you have a fever or feel hot?', ['No fever', 'None'], ['Mild fever', 'Mild'], ['High fever', 'High']),
  q('bleeding', 'Bleeding', 'Any vaginal bleeding?', ['No bleeding', 'None'], ['Light spotting', 'Light'], ['Heavy bleeding', 'Heavy']),
  q('else', 'Anything else', 'Last question: Is there anything else about your health you want to share? Reply with your message, or send 0 to skip.'),
];
export const THANKS = 'Thank you for completing your check-in! Your health worker has been updated. Take care of yourself and your baby.';

/** the reply to every question asked so far, by id: 1 to 4, and 0 for the last one */
export type Replies = Record<string, number>;

/** the question after this one, or null when that was the last */
export function after(id: string, replies: Replies): string | null {
  const well = replies.feeling === 1;
  switch (id) {
    case 'feeling':
      return well ? 'baby' : 'headache';
    case 'headache':
      return replies.headache === 1 ? 'vision' : 'lasted';
    case 'lasted':
      return 'vision';
    case 'vision':
      return 'swelling';
    case 'swelling':
      return 'pain';
    case 'pain':
      return 'baby';
    case 'baby':
      if (replies.baby !== 1) return 'fever';
      return well ? 'else' : 'bleeding';
    case 'fever':
      return 'bleeding';
    case 'bleeding':
      return 'else';
    default:
      return null;
  }
}
