module.exports = {
  env: {
    browser: true,
    es2021: true,
    node: true,
    worker: true
  },
  extends: 'standard',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module'
  },
  rules: {
    'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    'no-console': 'off',
    'camelcase': 'warn',
    'semi': ['error', 'never'],
    'quotes': ['error', 'single'],
    'indent': ['error', 2],
    'comma-dangle': ['error', 'never'],
    'space-before-function-paren': ['error', 'always'],
    'eol-last': ['error', 'always']
  },
  globals: {
    SharedArrayBuffer: 'readonly',
    Atomics: 'readonly'
  }
}
