# emad.gg

A personal site built as a 3D passport. Open it and turn the pages.

**Live: [emad.gg](https://emad.gg)**

[![The identity page](docs/screenshots/identity.jpg)](https://emad.gg)

## Run it

Needs Node 20.19 or newer.

```sh
cd passport
npm install
npm run dev      # http://127.0.0.1:5174
npm run build    # writes passport/dist/
npm test         # lint and a page-turn check
```

To change the text, edit `passport/src/content.js`, then run `npm run bake` and `npm run build`.

## How it's built

- Three.js and plain JavaScript, bundled with Vite. No framework.
- The book is real geometry. Each sheet bends as it turns.
- The cover and pages are drawn in code on canvas. Pages are saved as images at build time.
- One light follows the cursor, or the phone's tilt.
- `passport/dist/` is the built site. It is static, so any host works.

More in [docs/](docs/).

## License

Code: [MIT](LICENSE). The name, photo and text are Emad's. The Arms of Canada and the passport cover design belong to the Government of Canada. This is not a travel document.
