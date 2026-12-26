import type { CSSProperties } from 'react';
import { COLOURS, GREEN_ON, OWN_COLOURS, VERSIONS } from '@/content/studies';

/**
 * What the case study about this website shows of it: its four colours and
 * where the green one is, and what stood on the homepage in each version. All
 * of them are pictures of the site itself, the old ones taken from the old code.
 */

interface Picture {
  src: string;
  w: number;
  h: number;
  alt: string;
}

const DIR = '/images/studies/';

const GREEN: Picture[] = [
  { src: `${DIR}green-helmet.webp`, w: 360, h: 360, alt: 'The seal’s silver helmet with a small green light on its brow.' },
  { src: `${DIR}green-tech.webp`, w: 360, h: 360, alt: 'A technology piece in the visitor’s hand. It has turned green.' },
  { src: `${DIR}green-line.webp`, w: 360, h: 360, alt: 'The factory’s dashboard. Eight bars are white and the one for line 4 is green.' },
  { src: `${DIR}green-message.webp`, w: 360, h: 360, alt: 'A green thread with a message on it, between two hills with houses.' },
  { src: `${DIR}green-menu.webp`, w: 360, h: 360, alt: 'The list of work. The name of the page that is open is green.' },
];
const OWN: Picture[] = [
  { src: `${DIR}own-roblox.webp`, w: 360, h: 360, alt: 'A small island with a red and white windmill and yellow trees.' },
  { src: `${DIR}own-albums.webp`, w: 360, h: 360, alt: 'Records in a crate, their covers in green, blue, white and red.' },
  { src: `${DIR}own-game.webp`, w: 360, h: 360, alt: 'A blocky figure in a dark cave with a glowing red crystal.' },
  { src: `${DIR}own-strawberry.webp`, w: 360, h: 360, alt: 'A red strawberry in the robot arm’s gripper.' },
];
const OLD: Picture[] = [
  { src: `${DIR}site-original.webp`, w: 640, h: 480, alt: 'A drawing of John with headphones and a record player in his arms. A speech bubble says: Welcome! Make yourself at home and see what’s here.' },
  { src: `${DIR}site-records.webp`, w: 640, h: 480, alt: 'A 3D figure with headphones behind a large record player with the letters John Nguyen on it.' },
  { src: `${DIR}site-matcha.webp`, w: 640, h: 480, alt: 'A bowl with a whisk, a glass of iced matcha, a tin and a spoon on a tray, behind the letters John Nguyen.' },
  { src: `${DIR}site-cream.webp`, w: 900, h: 675, alt: 'A crème brûlée with a sleepy seal of whipped cream and a strawberry on it. A glass of iced matcha stands behind it.' },
  { src: `${DIR}site-now.webp`, w: 900, h: 675, alt: 'The same dessert. The seal wears a silver helmet, and a robot arm holds a strawberry in front of it.' },
];

const Img = ({ src, w, h, alt }: Picture) => <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" />;

const Row = ({ title, says, of }: { title: string; says: string[]; of: Picture[] }) => (
  <>
    <h3>{title}</h3>
    <ul className="cl-row" style={{ '--n': of.length, '--m': of.length > 4 ? 3 : 2 } as CSSProperties}>
      {of.map((p, i) => (
        <li key={p.src}>
          <Img {...p} />
          <span>{says[i]}</span>
        </li>
      ))}
    </ul>
  </>
);

export const Colours = () => (
  <figure className="fig colours" data-theme="light">
    <ul className="cl-bar" aria-label="The colours of this site">
      {COLOURS.map(({ name, hex }) => (
        <li key={name} style={{ '--c': hex } as CSSProperties}>
          <b>{name}</b> <span>{hex}</span>
        </li>
      ))}
    </ul>
    <Row title="Where the green goes" says={GREEN_ON} of={GREEN} />
    <Row title="What keeps its own colours" says={OWN_COLOURS} of={OWN} />
  </figure>
);

export const Versions = () => (
  <figure className="fig versions" data-theme="dark">
    <ol>
      {VERSIONS.map(({ what, why }, i) => (
        <li key={what}>
          <Img {...OLD[i]} />
          <div>
            <h3>{what}</h3>
            <p>{why}</p>
          </div>
        </li>
      ))}
    </ol>
  </figure>
);
