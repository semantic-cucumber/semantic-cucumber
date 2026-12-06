// Paths are relative to this example (npm run -w runs here).
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/!(*.test).ts', 'test/integration/steps/**/*.ts'],
  format: ['summary'],
  formatOptions: { snippetInterface: 'async-await' },
};
