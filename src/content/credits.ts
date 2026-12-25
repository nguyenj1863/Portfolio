/**
 * What this site borrows, and from whom. It is the closed list at the end of
 * Contact: some of these ask to be named on the page itself, and the others
 * deserve it. How each of them is used is in docs/ASSETS.md.
 */
export interface Credit {
  what: string;
  who: { name: string; href?: string }[];
}

export const CREDITS: Credit[] = [
  { what: 'Type', who: [{ name: 'Archivo, Archivo Black, IBM Plex Mono and Reenie Beanie' }] },
  { what: 'City data', who: [{ name: 'Contains information licensed under the Open Government Licence – Toronto', href: 'https://open.toronto.ca/open-data-licence/' }] },
  {
    what: 'Maps',
    who: [
      { name: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
      { name: '© Mapbox', href: 'https://www.mapbox.com/about/maps/' },
    ],
  },
  { what: 'Album covers', who: [{ name: 'Their artists and labels' }] },
  { what: 'Chiikawa', who: [{ name: 'Nagano' }] },
  { what: 'Logos', who: [{ name: 'The projects and companies they stand for' }] },
];
