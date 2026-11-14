# emad.gg

**A personal portfolio that is a passport.** A 3D Canadian-style passport lies on a desk; you open it, turn its pages, and read who Emad is and what he has built. Everything is drawn in code with Three.js: the book's geometry, the paper, the foil, the glare.

**Live: [emad.gg](https://emad.gg)**

[![The identity page, with the glare crossing the card](docs/screenshots/identity.jpg)](https://emad.gg)

| Closed, on the desk | A page mid-turn | A project page |
| --- | --- | --- |
| ![Closed passport](docs/screenshots/closed.jpg) | ![A page turning](docs/screenshots/page-turn.jpg) | ![The Koa project page](docs/screenshots/project-page.jpg) |

## What it does

- **A real book, not a flipbook.** Every sheet is a thin solid that bows along its width as it turns. Pages never crease, never pass through each other, and several can be in the air at once.
- **Turn it however you like.** Drag from any point, tap, swipe, or use the arrow keys, PageUp/PageDown, Home and End. A page can be held mid-turn and let go.
- **Light that answers you.** One soft light follows the cursor on desktop and the phone's tilt on mobile, so the laminate, the hologram and the gold foil catch it the way the real materials do.
- **Fast.** The closed book paints first. Page images load in reading order, off the main thread, and reach the GPU before the page is turned to.
- **Accessible.** Keyboard navigation, a screen-reader caption for every spread, a no-script fallback, and reduced-motion support.
- **Self-contained.** No framework, no CDN, no analytics, no cookies. Fonts are self-hosted.

## Tech stack

| | |
| --- | --- |
| Rendering | [Three.js](https://threejs.org) (WebGL 2), custom geometry and shader hooks |
| Page artwork | Canvas 2D, drawn in millimetres, baked to WebP at build time |
| Build | [Vite](https://vite.dev) |
| Language | Plain JavaScript (ES modules) |
| Testing and capture | [Playwright](https://playwright.dev) in Chrome, Firefox and WebKit; ESLint |
| Hosting | Any static host (the live site runs on Cloudflare) |

## Run it

Requires Node 20.19 or newer.

```sh
cd passport
npm install
npm run dev        # http://127.0.0.1:5174
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build into `passport/dist/` |
| `npm run preview` | Serve the built site on port 4174 |
| `npm run bake` | Redraw the page images after changing what a page shows (needs Chrome) |
| `npm test` | ESLint, then an offline check that no turning page sinks through the one beneath it |

To change the words, edit [`passport/src/content.js`](passport/src/content.js), then `npm run bake` and `npm run build`. The build refuses to ship page images that are older than the code that draws them.

## Project structure

```
.
├── passport/                The site
│   ├── index.html           Entry page (meta tags, no-script fallback)
│   ├── src/
│   │   ├── main.js          Scene, camera, input, loading, glare
│   │   ├── book.js          The book's geometry: sheets, binding, page turns
│   │   ├── textures.js      Draws the cover and every page on canvas
│   │   ├── content.js       Every word printed in the book
│   │   ├── engrave.js       The engraved scenes behind the pages
│   │   ├── security.js      Security-print inks and guilloche patterns
│   │   ├── desk.js, env.js, backdrop.js, hand.js, noise.js
│   │   ├── baked/           Page images produced by `npm run bake`
│   │   ├── cover-foil.png   Foil mask for the cover
│   │   └── portrait.png     The photo on the identity page
│   ├── public/              Files copied as they are (headers, robots.txt, manifest)
│   ├── reference/           The cover reference the foil mask is traced from
│   ├── tools/               Bake, capture, performance and correctness scripts
│   └── dist/                Built site, committed (see Deploying)
├── docs/
│   ├── architecture.md      How it is built, file by file
│   ├── development.md       Workflow, tools, conventions
│   └── screenshots/
└── .github/workflows/ci.yml Lint, check and build (master and pull requests)
```

More detail: [architecture](docs/architecture.md) and [development](docs/development.md).

## Deploying

The build output in `passport/dist/` is a plain static folder with relative paths. Upload it to any static host and it works; there is no server code and nothing to configure.

- `dist/` is committed, so every commit carries exactly the files that were live at that point. CI fails if it drifts from the source.
- `dist/_headers` sets caching and robots headers on hosts that read that file (Cloudflare Pages, Netlify). Hashed files under `assets/` are cached forever; `index.html` is not.
- No credentials are stored in this repository. Deploys are run by hand with the host's own tooling, and its credentials stay with the host.
- **The site is currently `noindex`.** Search engines are told to stay away in three places: the `<meta name="robots">` tag in `passport/index.html`, `passport/public/_headers`, and `passport/public/robots.txt`. Remove all three to open it to search.

## License and credits

The code is released under the [MIT License](LICENSE).

That licence covers the code only. Not covered, and not for reuse:

- Emad's name, portrait and the portfolio text.
- The Arms of Canada and the passport cover design, which belong to the Government of Canada. They are reproduced here as an artistic reference in a personal portfolio; the cover reference file comes from Wikimedia Commons. This is not a travel document and the inside pages say so.

Fonts are bundled under the SIL Open Font License: Inter, Jost, IBM Plex Mono, Newsreader and B612 Mono.
