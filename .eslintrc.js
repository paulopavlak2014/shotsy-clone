// Configuração do ESLint (Expo SDK 50 / ESLint 8).
module.exports = {
  root: true,
  extends: 'expo',
  settings: {
    'import/resolver': {
      typescript: { project: './tsconfig.json' },
    },
  },
  ignorePatterns: [
    'node_modules/',
    'dist/',
    'dist-web/',
    'dist-android/',
    'android/',
    'ios/',
    'public/sqljs/',
    'coverage/',
  ],
  overrides: [
    {
      // API e testes rodam no Node, não no navegador.
      files: ['src/api/**/*.js', 'tests/**/*.{ts,js}'],
      env: { node: true, es2022: true },
    },
  ],
};
