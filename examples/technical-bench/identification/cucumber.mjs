// Paths are relative to this folder.
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary'],
  formatOptions: { snippetInterface: 'async-await' },
};
