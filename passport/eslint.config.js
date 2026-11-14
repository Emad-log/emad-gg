import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'shots/', 'node_modules/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  // The site itself, and the two tool pages Vite serves to a browser.
  { files: ['src/**/*.js', 'tools/bake.js', 'tools/flat.js'], languageOptions: { globals: globals.browser } },
  // Node scripts. Most drive a browser and pass callbacks into the page, so
  // browser globals are legitimate inside them too.
  { files: ['tools/**/*.mjs', '*.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
