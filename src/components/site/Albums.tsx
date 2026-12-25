import { ALBUMS, WALL } from '@/content/albums';

/** Every album on the list, by colour. A cover leads to its album on Spotify. */
export default function Albums() {
  return (
    <ul className="wall">
      {ALBUMS.map((a) => {
        const x = a.cell % WALL.cols;
        const y = Math.floor(a.cell / WALL.cols);
        return (
          <li key={a.slug}>
            <a href={a.href} target="_blank" rel="noopener noreferrer">
              <span
                className="wall-cover"
                aria-hidden="true"
                style={{ backgroundImage: `url(${WALL.url})`, backgroundSize: `${WALL.cols * 100}% ${WALL.rows * 100}%`, backgroundPosition: `${(x / (WALL.cols - 1)) * 100}% ${(y / (WALL.rows - 1)) * 100}%` }}
              />
              <strong>{a.title}</strong>
              <span>
                {a.artist}, {a.year}
              </span>
              <span className="sr-only"> (opens Spotify in a new tab)</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
