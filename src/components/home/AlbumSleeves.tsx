'use client';

/**
 * Favourite records as sleeves on a shelf. The covers are the only place on
 * the site where full colour is allowed: everything else stays monochrome.
 */
export interface Album {
  title: string;
  artist: string;
  image: string;
}

export function AlbumSleeves({ albums }: { albums: Album[] }) {
  return (
    <ul className="sleeves" aria-label="Favourite albums">
      {albums.map((a) => (
        <li key={`${a.artist}-${a.title}`} className="sleeve">
          <figure tabIndex={0}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.image} alt="" width={160} height={160} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <figcaption>
              <span className="sleeve-title">{a.title}</span>
              <span className="sleeve-artist">{a.artist}</span>
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
