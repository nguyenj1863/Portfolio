/**
 * npm run photo -- <picture>
 *
 * John's photograph for the card behind the LinkedIn link. LinkedIn only shows
 * it to people, not to programs, so it has to be saved by hand: open the
 * profile, open the photo, save it, and give the file to this script. It is cut
 * to a square in the middle, never stretched, and made small enough for the
 * card, with the slight sharpening that a picture needs when it is made that
 * much smaller. What is transparent in it becomes white. The card shows it from the next build on; without it the card is as it
 * was. Nothing about the camera or the place stays in the file.
 */
import fs from 'node:fs';
import sharp from 'sharp';

/** four pixels for every one on the card, which is 58 wide */
const SIDE = 232;
const OUT = 'public/images/previews/linkedin.webp';

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Which picture? npm run photo -- path/to/the/photo.jpg');
  process.exit(1);
}
const { width = 0, height = 0 } = await sharp(file).metadata();
if (Math.min(width, height) < SIDE / 2) {
  console.error(`That picture is ${width} by ${height}. It would look blurred: at least ${SIDE / 2} by ${SIDE / 2}, please.`);
  process.exit(1);
}
const side = Math.min(SIDE, width, height);
const { size } = await sharp(file).rotate().flatten({ background: '#fff' }).resize(side, side, { fit: 'cover' }).sharpen({ sigma: 0.7, m1: 0.4, m2: 1.6 }).webp({ quality: 90 }).toFile(OUT);
console.log(`${OUT}: ${side} by ${side}, ${(size / 1000).toFixed(1)} kB`);
