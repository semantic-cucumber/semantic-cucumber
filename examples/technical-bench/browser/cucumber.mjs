// Paths are relative to this folder: a front suite has an infra of its own, so it is a project of its own.
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary'],
  formatOptions: { snippetInterface: 'async-await' },
};
