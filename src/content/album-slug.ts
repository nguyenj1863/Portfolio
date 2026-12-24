/** the name an album's cover is filed under: letters and digits of its title (scripts/albums.mjs uses this too) */
export const slugOf = (a: { title: string }) =>
  a.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'\u2019.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
