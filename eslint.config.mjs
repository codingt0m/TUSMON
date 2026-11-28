import js from '@eslint/js';
import globals from 'globals';

export default [
    {
        ignores: ['node_modules/', 'config.js', 'playwright-report/', 'test-results/'],
    },
    js.configs.recommended,
    {
        files: ['src/**/*.js'],
        languageOptions: {
            sourceType: 'module',
            globals: { ...globals.browser, firebaseConfig: 'readonly' },
        },
    },
    {
        files: ['scripts/**/*.mjs', 'tests/**/*.mjs', '*.mjs'],
        languageOptions: { sourceType: 'module', globals: { ...globals.node } },
    },
    {
        files: ['tests/e2e/**/*.mjs'],
        languageOptions: { globals: { ...globals.browser, ...globals.node } },
    },
    {
        files: ['build-config.js'],
        languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
    },
    {
        rules: {
            'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
            eqeqeq: ['error', 'always', { null: 'ignore' }],
            'no-var': 'error',
            'prefer-const': 'error',
        },
    },
];
