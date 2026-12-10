# lucylu.org

The personal website of [Lucy Lu](https://lucylu.org). The homepage (`index.html`) is an interactive 3D scene (also kept at `3d.html`) built in Three.js with Sunrise / Dusk / Rain / Night lighting. Each section of the site moves the camera to its own view. Other pages: `research/` (the plain page to link in applications), `apps/`, `cv/`, `text/` (a plain-text version) and `writing/`.

## Sections

1. **Hello:** who I am now, with links to research, the CV and the animation work
2. **Apps:** links to the app store at `apps/`
3. **Writing:** recent posts from lulucy.org
4. **Research:** the studies (memory-pilot, Heatloop), ARC-AGI tools and *On the Prime Pairs*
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

## Loading and speed

While the scene builds, a loader shows the LL monogram as a lava lamp: the two L's melt, drift past each other (one rising, one sinking) and re-form in each other's places, with loose wax floating around them. It's CSS only (transform, opacity and filter, which Chrome animates on the compositor), so it keeps moving even while the browser is busy. Before the first frame the shaders are compiled with `renderer.compileAsync`, which runs off the main thread where the browser supports `KHR_parallel_shader_compile`. The scene draws at up to 1.5 device pixels per CSS pixel and steps down a quarter at a time (to 1, or 0.75 on 1x screens) when frames run below about 40 fps, climbing back when there's room. `?hq` turns that off and draws at up to 2x, for screenshots.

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
