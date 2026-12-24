# Where things come from

Everything on the stage that is not listed here was made for this site: the models are built by the scripts in `assets-src/blender/stage`, and the prints on them (screens, tickets, labels, stickers) are drawn in code beside the scene that uses them.

## Study Pet (`public/images/stage/study-pet`)

- `fifo-*.webp`, `stable-*.webp`, `bst-*.webp`, `hash-*.webp`, `dead-*.webp` and `library.webp` are pictures of the real app. Its own popup and library widgets were drawn off screen at three times their size, with a temporary database holding five questions and the names of three sample documents that were made up for this. No study material, account or settings of a real person is in them. The popup's glass is flattened onto a plain grey-green (it is see-through in the app).
- `pet.webp` holds the frames of the four animations the app ships with. **The characters are Chiikawa, third-party artwork.** They belong to their rights holders, they are not covered by this repository's licence, and they appear only to show the project as it is. No model, drawing or label of this site is derived from them, and removing them means removing this one file and `studypet.pet.ts`.

## Music (`public/images/albums`)

- One picture per album, and `crate.webp`, all of them on one sheet. **They are the original covers and belong to the labels and artists.** `scripts/albums.mjs` fetches them from Spotify's public embed service (no account or key) at 640 pixels and changes nothing but the size and the file format. The list in `src/content/albums.json` is John's own.
- The backs of the sleeves, the record labels, the card and the stencil are drawn by this site from the album's name, artist and year and the colours of its cover. They don't copy the real ones.
- Each album links to its page on Spotify. Nothing plays here.

## Contact (`public/images/contact`)

- `note.svg` is the thank-you on the back of the receipt. `assets-src/blender/stage/pen_note.py` writes it from the outlines of **Reenie Beanie** by James Grieshaber (SIL Open Font License 1.1, `assets-src/fonts/ReenieBeanie-OFL.txt`), each word a little askew. John's own handwriting can replace it: any SVG or picture of the same shape.
- The barcode on the receipt is a real one (Code 128) and reads "you scanned it!".

## Fonts, icons

See the README.
