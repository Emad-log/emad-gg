# Development

Run everything from `passport/`.

```sh
npm install
npm run dev        # http://127.0.0.1:5174
npm run bake       # redraw page images, about 40 s, needs Chrome
npm run build      # write dist/
npm run preview    # serve dist/ on port 4174
npm test           # ESLint and tools/flip-check.mjs
```

Run `npm run bake` after changing what a page shows: `content.js`, `textures.js`, `engrave.js`, `security.js`, `noise.js` or `portrait.png`.

`dist/` is committed because the site is deployed by uploading that folder. Rebuild before you commit.

## Deploying

Upload `passport/dist/` to any static host. `_headers` sets caching and robots headers on Cloudflare Pages and Netlify. No credentials are stored in this repo.

The site is `noindex`. To allow search engines, remove the robots meta tag in `index.html`, the header in `public/_headers`, and `public/robots.txt`.

## Screenshots

```sh
npm run build && npm run preview &
node tools/shoot.mjs shots/my-change
```

Output goes to `passport/shots/`, which git ignores. The tools use the system Chrome. Set `CHROME=/path/to/chrome` to use another.

URL switches: `?nodof` (no depth of field), `?nobitmap` (older Safari image path), `?ids` (flat colour per page face).

## Tools (`passport/tools/`)

| Tool | Use |
| --- | --- |
| `bake.mjs` | Draw the pages into `src/baked/`. |
| `shoot.mjs` | Full set of stills. |
| `probe.mjs` | A few stills, quickly. |
| `flat.mjs` | Page textures without the 3D scene. |
| `browsers.mjs` | Run the site in Chrome, Firefox and WebKit. |
| `links.mjs` | Check every printed link. |
| `flip-check.mjs` | Check that no page passes through another. No browser needed. |
| `flip-frames.mjs` | The same check, frame by frame in the real renderer. |
| `flip-perf.mjs` | Main-thread cost of fast flipping. |
| `geom-hash.mjs` | Fingerprint the geometry, to prove a refactor changed nothing. |
| `bench-turn.mjs` | Time the geometry code. |
| `cover-mask.mjs` | Rebuild the cover foil mask from the reference SVG. |
| `icons.mjs` | Render the two manifest icons. |
| `compare.py` | Before and after sheets. |

Each tool has its usage in a comment at the top.
