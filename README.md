# lucylu.org

The personal website of [Lucy Lu](https://lucylu.org). The homepage (`index.html`) is an interactive 3D scene (`3d.html` forwards to it; if `next/` becomes the homepage, move the 3D page there) built in Three.js with Sunrise / Dusk / Rain / Night lighting. Each section of the site moves the camera to its own view. Other pages: `research/` (the plain page to link in applications), `apps/`, `cv/`, `text/` (a plain-text version), `blog/` (`writing/` holds redirects to it) and `404.html`, which GitHub Pages shows for any missing address.

## Sections

1. **Hello:** who I am now, with links to research, the CV and the animation work
2. **Apps:** links to the app store at `apps/`
3. **Research:** the studies (memory-pilot, Heatloop), ARC-AGI tools and *On the Prime Pairs*
4. **Blog:** recent posts, at `blog/` (the old `writing/` addresses redirect there)
5. **Contact:** email form and address, GitHub, YouTube, X, Instagram, LinkedIn

## Controls

| Input | Action |
| --- | --- |
| Drag | Turn the view (the loop keeps closing) |
| Scroll | Zoom |
| `←` / `→`, `1`–`5` | Move between sections |
| `F` or `Space` | Toggle first-person ride |
| Sunrise / Dusk / Rain / Night | Time of day |
| Still / Ride / First person | Camera mode |
| ⌖ True angle | Snap back to the isometric angle |

## Running locally

Each page is a single HTML file that loads Three.js from a CDN via an import map. It needs to be served over HTTP, not opened as a file:

```sh
python -m http.server 8765
# then open http://localhost:8765/
```

On Windows, `launch-site.bat` starts that server if it isn't already running and opens the page in a normal Chrome window, so DevTools are available. `setup-desktop-shortcut.ps1` puts a "lucylu.org" shortcut on the Desktop (using `favicon.ico`) that runs the launcher.

## Drawing style (branch `ink-skin`)

A **Colour / Etching / Dither** switch in the header redraws the same scene in print. `ink.js` is a single post-process pass over the existing render (no geometry or material changes): Sobel contours that wobble and "boil" six times a second, engraving hatches that swell with *local* shadow, horizontal ripple strokes on the water, an engraved sky (starry at night), and procedural paper with fibres, chain lines, foxing and a handled edge. **Dither** (`dither.js`, after the Ashplate Dither experiments) prints the scene as a two-tone screen: brightness snapped to a 2px grid, softened past a focus ring, bloomed, outlined, then thresholded against a cross-cluster screen into ink and paper, with a printed sky, stars at night, rain streaks, and an ink-and-paper stock that changes with the time of day. `?pattern=cross|dots|bayer8|bayer4|noise` picks the screen.

At **Dusk** both printed styles take colour (the palette's `tint` weight): the etching gets a thin watercolour wash of the scene's own colours, like an old map, and the dither prints each colour channel in four levels. The interface keeps Colour's fonts, sizes and rounded shapes in every style, so nothing moves when the style changes; Etching only recolours it in ink on paper. The choice is remembered per device; `?skin=color|ink|dither` picks one from the URL (`map` still opens Etching).

## Blog metadata

After Blog Studio writes a post it runs `python tools/blog-meta.py`, which fills in what search engines and link previews read for every post on the Blog list: a tidy description, a preview image (the post's cover, else its first wide photo, else a title card drawn into `blog/img/<slug>/card.png`), the published date, Twitter tags and schema.org data between `<!-- blog-meta -->` markers. It also writes the RSS feed `blog/feed.xml` and sets every `<lastmod>` in `sitemap.xml` to a real date. Running it again changes nothing, so it's safe to run by hand after editing a post.

The blog, Research and Apps pages load their fonts from `fonts/google/` too (`blog.css` and `fonts.css`), like the homepage.

## Loading and speed

The homepage is built to open quickly on a slow phone connection and an older device.

- **Everything comes from lucylu.org itself.** three.js is a trimmed, minified bundle in `vendor/` (only the classes the page uses), and the fonts (Instrument Serif, Manrope, EB Garamond, IM Fell) are in `fonts/google/` with their `@font-face` rules inline in the page. The first paint waits on no stylesheet and the page opens no connection to a CDN (content delivery network) or to Google. Analytics (GoatCounter) loads only once the scene is on screen.
- **After using a new `THREE.Something`,** rebuild the bundle: `cd tools && npm i --no-save three@0.169.0 esbuild && node build-three.mjs`. It writes a new hashed file to `vendor/` and updates the import map. A GitHub Action (`.github/workflows/check-three.yml`) fails if the page uses a class the bundle is missing.
- **Loader:** while the scene builds, the LL monogram swoops into a spinning whirl of wax, which spirals out into a tight ball of "Lucy Lu" (every letter the height of the L's), then swoops back into the whirl and out as the LL (a 5.6-second loop). As a ball it keeps turning, thumps on a 0.7-second beat, and each letter squashes and stretches like wax, out of step with the others. It's a vibe rather than something to read. The lowercase letters are thick rounded strokes, so they melt like the L's. It's CSS only (transform, opacity and filter, which Chrome animates on the compositor), so it keeps moving even while the browser is busy.
- **Shaders** are compiled with `renderer.compileAsync` before the first frame, off the main thread where the browser supports `KHR_parallel_shader_compile`.
- **Adaptive quality:** the scene draws at up to 1.5 device pixels per CSS pixel. When frames run below about 40 fps it steps down: resolution a quarter at a time (to 1, or 0.75 on 1x screens), then a 1024 shadow map, then the water reflection redrawn every other frame. It climbs back when there's room.
- **Light mode** starts on those lower settings, with antialiasing off, for phones with 4 or fewer cores or 3 GB or less memory, devices with 2 cores or 2 GB, and browsers with Data Saver on. `?lite` forces it; `?hq` turns all of this off and draws at up to 2x, for screenshots.
- **Repeat visits:** `sw.js` (a service worker) keeps three.js, the fonts, sounds and images on the device. The page itself is always fetched fresh first, so a new deploy shows up on the next visit, and the cached copy is used if the network is down or takes over 4 seconds. It only touches the homepage and its files; other pages go straight to the network.

## Sound

The **Sound** button (on by default from the first tap, turning it off is remembered per device) loads the recordings in `audio/` and plays:

- **Beds**, each looped with a crossfade: the sea's waves, the waterfall (louder in close-ups and near it in first person), and a time-of-day layer: morning birds at Sunrise, an afternoon bed at Dusk, a night bed at Night. Rain is synthesized.
- **Interface sounds:** a tick on the time and camera buttons, water drops on taps and links, a swoosh between sections, bubbles when sound turns on.
- **Events:** a splash when the paper boat lands, occasional synthesized gulls (not at night), and everything muffled while the rider is underwater.

`audio/` holds trimmed, loudness-matched web copies of the originals in `Ambient_and_SFX/`, which is kept out of git.

## App store (`apps/`)

`apps/index.html` is a store page for the games, web apps and toys, at [lucylu.org/apps](https://lucylu.org/apps/). Everything on it comes from `apps/catalog.js`; each entry's `access` decides its button and its "How to get it" note:

- `play`: hosted in this repo under `apps/<id>/` (single-file pages, copied from the Claude artifacts)
- `open`: a live web app on its own site
- `watch`: retired from the App Store; plays the gameplay video

Posters and the short muted loops live in `apps/media/`, captured from the live pages with headless Chrome and ffmpeg. Opening `apps/#<id>` goes straight to that app's details.

## Hosting

The site is served by GitHub Pages from the root of `main`. `CNAME` holds the custom domain and `.nojekyll` turns off Jekyll processing.

## Making it yours

All of the site's text lives in the `SITE` block near the top of the script in `index.html`: your name, a role line, and a list of chapters. Each chapter has a `title`, a `body`, some `links`, and a camera `view`:

- `yaw` / `pitch`: offset from the true angle in radians. The loop stays closed within about ±0.5 yaw and −0.3 to 0.7 pitch.
- `zoom`: `1` shows the whole loop.
- `focus`: `'loop'`, `'lookout'`, `'fisher'` or `'rider'`.
