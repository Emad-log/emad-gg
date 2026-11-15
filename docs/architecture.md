# Architecture

The app is in `passport/`. It is a static site: no server, no CDN, no analytics.

## Source files (`passport/src/`)

| File | What it does |
| --- | --- |
| `main.js` | Scene, camera, input, loading, glare. |
| `book.js` | Geometry. Every sheet is a thin solid that bends as it turns. Only sheets that moved are rebuilt each frame. |
| `textures.js` | Draws the cover and every page on canvas, in millimetres. |
| `content.js` | Every word printed in the book. |
| `engrave.js` | The line-art scenes behind the pages. |
| `security.js` | Ink blends, guilloche patterns and stamps. |
| `env.js` | The room the book reflects. |
| `desk.js`, `backdrop.js` | The felt desk and the blurred background. |
| `baked/` | Page images made by `npm run bake`. |
| `cover-foil.png` | Foil mask for the cover, traced from `reference/canadian-passport-cover.svg`. |

## Pages are baked

Drawing the pages in the browser was slow, so `npm run bake` draws them once in headless Chrome and saves them to `src/baked/` as WebP. The build fails if those images are older than the code that draws them.

The cover, desk and room are still drawn in the browser at load.

## Loading

The closed book shows first. Page images load in reading order, off the main thread, and go to the GPU one strip per frame. A page shows a blurred preview until its image arrives.

## Input

- Drag, tap, swipe, arrow keys, PageUp, PageDown, Home, End.
- A page can be held mid-turn. Several pages can turn at once.
- Reduced motion skips the opening but still turns pages.
- On phones, a tap zooms between one page and the whole spread.

## Glare

One light. It follows the cursor on desktop and the tilt on phones.
