import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sourceHash } from './tools/bake-source.mjs';

// The pages ship as images baked from the code that draws them (npm run
// bake). A build with images older than that code would publish last week's
// pages, so it stops instead.
const bakedPagesCurrent = () => ({
  name: 'baked-pages-current',
  apply: 'build',
  buildStart() {
    const root = fileURLToPath(new URL('.', import.meta.url));
    const have = JSON.parse(readFileSync(root + 'src/baked/pages.json', 'utf8')).source;
    if (have !== sourceHash(root)) this.error('src/baked is older than the code that draws the pages. Run `npm run bake`, then build again.');
  },
});

// Download hints for the images the first spreads need, so they start with
// the page and not when the script has run to the point of asking. They are
// fetched the way the script fetches them (fetch, same origin: `as=fetch
// crossorigin`), at low priority so they never hold up the script itself.
// The names are the hashed ones the build wrote.
const EARLY = /^assets\/(insideFront|data|data-relief|contents|p0)\.\d+-[\w-]+\.webp$/;
const preloadFirstPages = () => ({
  name: 'preload-first-pages',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const names = Object.keys(ctx.bundle || {});
      const tags = names.filter((n) => EARLY.test(n)).sort().map((n) => ({
        tag: 'link', injectTo: 'head', attrs: { rel: 'preload', as: 'fetch', crossorigin: '', fetchpriority: 'low', href: './' + n },
      }));
      const foil = names.find((n) => /^assets\/cover-foil-[\w-]+\.png$/.test(n));
      if (foil) tags.push({ tag: 'link', injectTo: 'head', attrs: { rel: 'preload', as: 'image', href: './' + foil } });
      return tags;
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [bakedPagesCurrent(), preloadFirstPages()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
  server: { host: '127.0.0.1', port: 5174 },
});
