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

export default defineConfig({
  base: './',
  plugins: [bakedPagesCurrent()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
  server: { host: '127.0.0.1', port: 5174 },
});
