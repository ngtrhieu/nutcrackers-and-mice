import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';

// A name starting with _ is unused on purpose.
const unused = ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }];

export default [
  { ignores: ['.shots/', 'dist/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': unused } },
  ...ts.configs.recommended.map((c) => ({ ...c, files: ['src/**/*.ts'] })),
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': unused,
      // `a ? b() : c()` and `a && b()` are fine as statements, as they are in the rest of the code.
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  // The type check knows every name, so ESLint needn't. Except here: the rules of the game must not touch the page,
  // and this fails on any name that belongs to the browser. `structuredClone` is in Node too.
  {
    files: ['src/sim/**'],
    languageOptions: { globals: { structuredClone: 'readonly' } },
    rules: { 'no-undef': 'error' },
  },
  { files: ['tools/**', 'test/**'], languageOptions: { globals: globals.node } },
];
