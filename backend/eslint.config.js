import globals from 'globals';
export default [{
  files: ['src/**/*.js', 'scripts/**/*.mjs', 'test/**/*.js'],
  ignores: ['src/uploads/**'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
  rules: {
    'no-unused-vars': ['error', { args: 'all', argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
    'no-undef': 'error',
  },
}];
