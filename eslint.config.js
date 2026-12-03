import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      'node_modules/**',
      'coverage/**',
      '.superpowers/**',
      '.playwright-mcp/**',
      'src/generated/**',
      'public/vendor/**', // Ionicons copied at build time (scripts/copy-ionicons.js)
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'tests/**/*.js', 'scripts/**/*.js', '*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    // The admin pages use ES modules; tailwind-config.js is a plain script that sets the Tailwind CDN's global.
    files: ['public/admin/js/**/*.js'],
    languageOptions: { globals: { ...globals.browser, tailwind: 'writable' }, sourceType: 'module' },
  },
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.ts'],
  })),
  {
    files: ['**/*.ts'],
    languageOptions: { globals: globals.node },
  },
];
