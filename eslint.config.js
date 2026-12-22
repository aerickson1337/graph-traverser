// Based on Chorescape's, without its Vue parts.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['web/dist/**', 'node_modules/**', 'coverage/**', 'test-results/**', 'playwright-report/**', '.build/**', 'site/**', '.cache/**'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      complexity: ['error', 20],
      'max-lines': ['error', 250],
      eqeqeq: 'error',
      'no-shadow': 'error',
      'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      'no-var': 'error',
      'object-shorthand': 'error',
      'prefer-const': 'error',
      // Text from the graph must never be parsed as HTML. Use h() from lib/dom.ts.
      'no-restricted-properties': ['error',
        ...['innerHTML', 'outerHTML', 'insertAdjacentHTML'].map((property) => ({ property, message: 'Build elements with h() from lib/dom.ts.' }))],
    },
  },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      'no-shadow': 'off',
      '@typescript-eslint/no-shadow': 'error',
      'no-unused-expressions': 'off',
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      // `() => draw()` as a handler is how this code is written.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // Numbers in text are fine; objects are not.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['web/src/api.gen.ts'], rules: { 'max-lines': 'off' } }, // generated, one interface for each Go type
  { files: ['web/**'], languageOptions: { globals: globals.browser } },
  { files: ['web/public/theme.js'], languageOptions: { sourceType: 'script' } },
  { files: ['docs/assets/javascripts/**'], languageOptions: { sourceType: 'script', globals: globals.browser } }, // the docs site's own script
  { files: ['scripts/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }, // the docs' pictures run parts in the page
  { files: ['test/**', '*.config.*'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }, // parts of the tests run in the page
);
