import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['.shots/'] },
  js.configs.recommended,
  // A name starting with _ is unused on purpose.
  { rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
  // src/sim gets no browser globals: the rules of the game must not touch the page.
  {
    files: ['src/**/*.js'],
    ignores: ['src/sim/**'],
    languageOptions: { globals: globals.browser },
  },
  { files: ['tools/**', 'test/**'], languageOptions: { globals: globals.node } },
];
