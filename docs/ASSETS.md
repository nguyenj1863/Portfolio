# Where things come from

Everything on the stage that is not listed here was made for this site: the models are built by the scripts in `assets-src/blender/stage`, and the prints on them (screens, tickets, labels, stickers, invoices) are drawn in code beside the scene that uses them. There are no third-party 3D models or textures. The notices the licences ask for are in `public/licenses.txt`, which every page links to from its head (`rel="license"`).

## GreenShift's city (`public/data/toronto.json`)

- **Contains information licensed under the Open Government Licence – Toronto.** The outlines of the 158 neighbourhoods, the green spaces, the rents of the 2021 census and the development applications come from [Open Data Toronto](https://open.toronto.ca), under [this licence](https://open.toronto.ca/open-data-licence/).
- `assets-src/data/toronto.py` turns the downloads into the file and says which ones it needs. The figures on the cards are the city's own, not scores of the project.
- The buildings, the CN Tower, the streetcar, the ferry and the stadium are this site's models. No operator's logo is on them.

## Study Pet (`public/images/stage/study-pet`)

- `fifo-*.webp`, `stable-*.webp`, `bst-*.webp`, `hash-*.webp`, `dead-*.webp` and `library.webp` are pictures of the real app. Its own popup and library widgets were drawn off screen at three times their size, with a temporary database holding five questions and the names of three sample documents that were made up for this. No study material, account or settings of a real person are in them. The popup's glass is flattened onto a plain grey-green (it is see-through in the app).
- `pet.webp` holds the frames of the four animations the app ships with. **The characters are Chiikawa by Nagano, third-party artwork.** They belong to their rights holders, they are not covered by this repository's licence, and they appear only to show the project as it is. No model, drawing or label of this site is derived from them. To remove them, take out this one file, `studypet.pet.ts` and `PetSprite.tsx`.

## Aasha (`public/images/studies/aasha-*.webp`, `public/images/previews/aasha*.webp`)

- Screenshots of the team's prototype with its sample patients, and one frame of its demo video. The people in them are made up.
- The map is drawn by Mapbox from OpenStreetMap: © [Mapbox](https://www.mapbox.com/about/maps/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Chromaticity (`public/images/stage/chromaticity`, `public/images/studies/chromaticity*`)

- The title screen and a short recording of the game as it was handed in at the hackathon. The film is silent and plays only when somebody asks for it.

## Link previews (`public/images/previews`)

- Small versions of the projects' own screens, listed in `src/content/previews.ts`. The cards for GitHub show what the repositories hold and are written by hand: a test checks that they match their links, not that the numbers are still current.
- Roblox shows this site's scene, because the pictures on the game's page are not John's.

## Music (`public/images/albums`)

- One picture per album, and `crate.webp`, all of them on one sheet. **They are the original covers and belong to the labels and artists.** `scripts/albums.mjs` fetches them from Spotify's public embed service (no account or key) at 640 pixels and changes nothing but the size and the file format. The list in `src/content/albums.json` is John's own.
- The backs of the sleeves, the record labels, the card and the stencil are drawn by this site from the album's name, artist and year and the colours of its cover. They don't copy the real ones.
- Each album links to its page on Spotify. Nothing plays here.

## Contact (`public/images/contact`)

- `note.svg` is the thank-you on the back of the receipt. `assets-src/blender/stage/pen_note.py` writes it from the outlines of **Reenie Beanie** by James Grieshaber (SIL Open Font License 1.1, `assets-src/fonts/ReenieBeanie-OFL.txt`), each word a little askew. John's own handwriting can replace it: any SVG or picture of the same shape.
- The barcode on the receipt is a real one (Code 128) and reads "you scanned it!".

## Pictures of the site itself

- `public/images/stills` stand in for the stage where it can't run, and `public/images/cards` come with shared links. `npm run stills` and `npm run cards` photograph the running site for them.

## Type and icons

- **Lettering on the platforms:** [Archivo Black](https://fonts.google.com/specimen/Archivo+Black), SIL Open Font License ([copy](../assets-src/fonts/ArchivoBlack-OFL.txt)), turned into meshes.
- **Text:** [Archivo](https://fonts.google.com/specimen/Archivo) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono), both SIL Open Font License, served from this site.
- **Icons:** [Simple Icons](https://simpleicons.org) (CC0) and [Font Awesome Free](https://fontawesome.com) (CC BY 4.0) through react-icons, and a few images from the original site (`public/images/tech_icons`). Product names and logos belong to their owners and only say what a project was built with.
