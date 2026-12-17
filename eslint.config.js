// Based on Chorescape's, without its Vue and TypeScript parts.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['web/vendor/**', 'node_modules/**', 'coverage/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      complexity: ['error', 20],
      eqeqeq: 'error',
      'no-shadow': 'error',
      'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      'no-var': 'error',
      'object-shorthand': 'error',
      'prefer-const': 'error',
      // Text from the graph must never be parsed as HTML. Use h() from ui.js.
      'no-restricted-properties': ['error',
        ...['innerHTML', 'outerHTML', 'insertAdjacentHTML'].map((property) => ({ property, message: 'Build elements with h() from ui.js.' }))],
    },
  },
  { files: ['web/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['web/js/theme.js'], languageOptions: { sourceType: 'script' } },
  { files: ['web/js/*.worker.js'], languageOptions: { sourceType: 'script', globals: globals.worker } },
  { files: ['test/**', '*.config.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }, // parts of the tests run in the page
];
