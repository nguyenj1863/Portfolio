# Where things come from

Everything on the stage that is not listed here was made for this site: the models are built by the scripts in `assets-src/blender/stage`, and the prints on them (documents, screens, receipts, folded paper) are drawn in code beside the scene that uses them. There are no third-party 3D models or textures. The notices the licences ask for are in `public/licenses.txt`, which every page links to from its head (`rel="license"`).

## The dessert

- The crème brûlée, the seal of whipped cream, its helmet and the strawberry are this site's own models (`build_dessert.py`), and so are the robot arm (`build_arm.py`), the spoon on Contact (`cutlery.py`) and the silver dome of the opening (`opening.ts`). A short video of a real dessert with a cream seal was the reference for the look. It is private and not in the repository, and nothing was traced or copied out of it.

## University of Guelph

- The computer and the six things that don't work are this site's own models (`build_guelph.py`). What is written on them is made up: no real request, account or code is shown.

## Roblox

- Both islands are this site's own models (`build_windmill.py`, `build_plastic.py`, `build_roblox.py`), made after the two islands of the game John began in 2017. That game's world is inspired by Gorillaz. None of the band's characters, pictures or music are used here, and nothing of Roblox's is.
- `public/images/previews/roblox-*.webp` are frames of the game itself.

## GreenShift's city

- The city is this site's own model (`build_greenshift.py`). No operator's logo is on its train, its stadium or its towers.
- **Contains information licensed under the Open Government Licence – Toronto.** The seven rents in `src/lib/stage/scenes/greenshift.ts`, by which the blocks rise, are the city's own: "Average monthly shelter costs for rented dwellings ($)" of the 2021 census, from the [Neighbourhood Profiles](https://open.toronto.ca/dataset/neighbourhood-profiles/) (158-neighbourhood model), under [this licence](https://open.toronto.ca/open-data-licence/). They are not scores of the project.

## Study Pet (`public/images/stage/study-pet`)

- `dead-*.webp` and `library.webp` are pictures of the real app, for its case study. Its own popup and library widgets were drawn off screen at three times their size, with a temporary database that held sample questions and the names of sample documents made up for this. No study material, account or settings of a real person are in them. The popup's glass is flattened onto a plain grey-green (it is see-through in the app).
- `pet.webp` holds the frames of the four animations the app ships with. **The characters are Chiikawa by Nagano, third-party artwork.** They belong to their rights holders, they are not covered by this repository's licence, and they appear only to show the project as it is. No model, drawing or label of this site is derived from them. To remove them, take out this one file, `studypet.pet.ts` and `PetSprite.tsx`.
- The notes on the laptop and the questions about them are this site's own, and made up.

## Aasha (`public/images/studies/aasha-*.webp`, `public/images/previews/aasha*.webp`)

- Screenshots of the team's prototype with its sample patients, and one frame of its demo video. The people in them are made up.
- The map is drawn by Mapbox from OpenStreetMap: © [Mapbox](https://www.mapbox.com/about/maps/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- The phone and the landscape on it (`build_aasha.py`) and the woman beside the houses (`build_woman.py`) are this site's own models. No place and nobody in particular is meant.

## Chromaticity (`chromaticity.level.ts`, `public/images/studies/chromaticity*`, `public/images/previews/chromaticity*`)

- The cave in the window is built from the sizes, places and colours in the game's [public code](https://github.com/nguyenj1863/Chromaticity). The pictures are the game itself, running, and its title screen.
- The controller is this site's own model and not a copy of the real one.

## Link previews (`public/images/previews`)

- Small versions of the projects' own screens, listed in `src/content/previews.ts`. The cards for GitHub show what the repositories hold and are written by hand: a test checks that they match their links, not that the numbers are still current.
- `avatar.webp` is the picture of John's own GitHub profile, and `linkedin.webp` the photograph from his LinkedIn profile, both supplied by him. `npm run photo -- <picture>` makes the second one: cut, made smaller and slightly sharpened, not retouched.

## Off the Clock

- `assets-src/albums` has one cover per album, and `public/images/albums` the two sheets made from them: the eight in the crate and all forty. **They are the original covers and belong to the labels and artists.** `scripts/albums.mjs` fetches them from Spotify's public embed service (no account or key) at 640 pixels and changes nothing but the size and the file format. The list in `src/content/albums.json` is John's own.
- The backs of the sleeves and the record labels are drawn by this site from the album's name, artist and year and the colours of its cover. They don't copy the real ones.
- Each album links to its page on Spotify. Nothing plays here.
- The crate (`build_music.py`), the turtle, its cake and the latte (`build_treats.py`) are this site's own models. A photograph of a soft toy was the reference for how displeased the turtle looks. It is private and not in the repository, and nothing was traced or copied out of it.
- The plane (`build_plane.py`) is this site's own model of a propeller plane of the 1940s with bent wings, in black, with a green tank and a white skull that is drawn in code. A picture of a toy after a plane in a Gorillaz video was the reference for its kind and its colours. That picture is private and not in the repository. There are no weapons on the model, no figure in it and none of the band's artwork on it.

## Contact

- The receipt is set in the site's own type. The barcode on it is a real one (Code 128) and reads "you scanned it!".

## Pictures of the site itself

- `public/images/stills` stand in for the stage where it can't run, and `public/images/cards` come with shared links. `npm run stills` and `npm run cards` photograph the running site for them.
- The pictures in the case study of Behind the Site (`site-*`, `green-*` and `own-*` in `public/images/studies`) are photographs of this site as it is and as it was in its earlier versions. Only `own-game` is a frame of Chromaticity itself.

## Type and icons

- **Titles on the plate:** [Barlow Condensed](https://fonts.google.com/specimen/Barlow+Condensed) Black, SIL Open Font License ([copy](../assets-src/fonts/BarlowCondensed-OFL.txt)), turned into meshes. The font file is only used to build them and is not shipped.
- **Raised letters on the models themselves:** [Archivo Black](https://fonts.google.com/specimen/Archivo+Black), SIL Open Font License ([copy](../assets-src/fonts/ArchivoBlack-OFL.txt)), used the same way.
- **Text, and what is printed on the sculptures:** [Archivo](https://fonts.google.com/specimen/Archivo) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono). Both are under the SIL Open Font License and served from this site.
- **Icons:** [Simple Icons](https://simpleicons.org) (CC0) and [Font Awesome Free](https://fontawesome.com) (CC BY 4.0) through react-icons. The hexagon with the C is made from Simple Icons' one for C++, which has no plain C. Product names and logos belong to their owners and only say what a project was built with.
