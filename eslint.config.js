import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['.shots/'] },
  js.configs.recommended,
  // src/sim gets no browser globals: the rules of the game must not touch the page.
  {
    files: ['src/**/*.js'],
    ignores: ['src/sim/**'],
    languageOptions: { globals: globals.browser },
  },
  { files: ['tools/**', 'test/**'], languageOptions: { globals: globals.node } },
];
