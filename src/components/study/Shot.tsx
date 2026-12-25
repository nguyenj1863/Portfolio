import type { ReactNode } from 'react';
import type { Theme } from '@/content/stops';

interface Picture {
  src: string;
  w: number;
  h: number;
}

/**
 * A real screenshot, shown in the page at a size that can be read. It is a
 * picture and nothing else: no link, no button, no larger version. Where a
 * screen is too dense the file is a crop of the part that matters, and a phone
 * gets a closer one.
 */
function Shot({ src, w, h, phone, alt, on, children }: Picture & { phone?: Picture; alt: string; on: Theme; children: ReactNode }) {
  return (
    <figure className="fig shot" data-theme={on}>
      <picture>
        {phone && <source media="(max-width: 640px)" srcSet={phone.src} width={phone.w} height={phone.h} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
      </picture>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

const DIR = '/images/studies/';

/** the people on it came with the prototype: they are made up, and it says so */
export const VisitMap = () => (
  <Shot
    on="dark"
    src={`${DIR}aasha-map.webp`}
    w={1472}
    h={1056}
    phone={{ src: `${DIR}aasha-map-phone.webp`, w: 785, h: 498 }}
    alt="A map with five numbered stops joined by a dashed line, two of them marked as emergencies and three as concerns. Other patients are marked as normal or to be watched."
  >
    The dashboard’s map. It puts the visits in order by risk and by distance. All patients are made up. Map data from OpenStreetMap.
  </Shot>
);

export const Gameplay = () => (
  <Shot
    on="light"
    src={`${DIR}chromaticity-run.webp`}
    w={1600}
    h={900}
    phone={{ src: `${DIR}chromaticity-run-phone.webp`, w: 900, h: 678 }}
    alt="A blocky figure, seen from behind, runs through a dark cave towards a red crystal. An orange target stands on a post beside it."
  >
    The first room of the game: a crystal to collect and an orange target to shoot.
  </Shot>
);
