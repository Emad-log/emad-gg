# Development

Everything here runs from `passport/`. None of the tools is part of the build.

## Everyday loop

```sh
npm install
npm run dev        # http://127.0.0.1:5174
npm run bake       # redraw the page images in src/baked/ (about 40 s)
npm run build      # write dist/
npm test           # lint + the offline page-turn check
```

Run `npm run bake` after any change to what a page shows: `src/content.js`, `src/textures.js`, `src/engrave.js`, `src/security.js`, `src/noise.js` or `src/portrait.png`. The build compares a hash of those files with the one recorded in `src/baked/pages.json` and stops if the images are stale.

`dist/` is committed on purpose: the site is deployed by uploading that folder, so each commit carries exactly the files that went live. Rebuild before committing a source change.

## Capturing stills

```sh
npm run build && npm run preview &     # serves dist/ on http://127.0.0.1:4174
node tools/shoot.mjs shots/my-change   # ONLY=closed,identity,... captures a subset
```

Stills land in `passport/shots/`, which is ignored by git; the handful used by the README live in `docs/screenshots/`. The capture tools drive the system Chrome through Playwright (`CHROME=/path/to/chrome` overrides the default `/usr/bin/google-chrome`). On a machine without a GPU Chrome falls back to software rendering and a full capture takes about an hour.

Useful URL switches: `?nodof` turns the depth-of-field pass off, `?nobitmap` forces the `<img>` decoding path older Safari takes, `?ids` draws every sheet face in a flat colour (used by `flip-frames`).

## Tools

- `node tools/flat.mjs <outDir> spread3,identity,cover` saves page and cover textures flat, without the 3D scene, in seconds (needs `npx vite --port 5190`).
- `node tools/probe.mjs <outDir> shots=closed:0,identity:1,s3:3` takes a few 3D stills in one browser session.
- `node tools/bench-turn.mjs` times the book geometry through a page turn.
- `node tools/flip-check.mjs` checks, without rendering, that a turning leaf never sinks under the page beneath it (every turn, plus a sweep of poses).
- `node tools/browsers.mjs <url> <outDir>` runs the site in every engine installed (Chrome, Firefox, WebKit): boots without errors, which way the page images are decoded, stills of two spreads, and a live pass with keys, a click and a tap. Each engine is also run with `?nobitmap`, which forces the `<img>` decoding path that browsers without a working flipped `ImageBitmap` take (Safari before 17).
- `node tools/geom-hash.mjs` fingerprints the book geometry through a set of poses: a change to `src/book.js` that is meant to change nothing must print the same lines.
- `node tools/flip-perf.mjs <url>` measures what the main thread does while an impatient visitor flips ten pages (long tasks, script time per frame, how long each input waits), with the CPU throttled 4x, on desktop and at 390 px. There is no GPU on the capture machine, so it does not measure frame rate.
- `node tools/flip-frames.mjs <url>` steps turns frame by frame on a fixed clock in the real renderer (`?ids` draws each sheet face in its own flat colour) and fails if any frame shows a page that should be covered. `--before` restores the old limits to reproduce the flash.
- `node tools/cover-mask.mjs` rebuilds the cover foil mask (`src/cover-foil.png`) from the reference SVG.
- `python3 tools/compare.py OUT.png "before" A.png "after" B.png` makes a before/after sheet.
- `node tools/links.mjs <url>` checks every printed link on every spread: where it sits, that a click opens it, and that nothing else is a link.
- `node tools/icons.mjs` re-renders the two web-manifest icons in `public/` from `tools/icon-app.svg`.
- `tools/compare-pass.sh` runs `compare.py` over two folders of stills; `python3 tools/perf-chart.py` charts `flip-perf` results; `node tools/geo-probe.mjs` prints the book's cross-section near the gutter.

## Conventions

- Plain ES modules, no framework, no TypeScript. Geometry in `book.js`, drawing in `textures.js`, scene and input in `main.js`.
- Every word printed in the book lives in `src/content.js`. Public information only.
- `.editorconfig` sets the whitespace rules; ESLint (`npm run lint`) catches real mistakes. The code is not auto-formatted: the drawing code is dense by design and a formatter would rewrite most of it for no gain.
- Commits say what changed for the visitor first, then how.
