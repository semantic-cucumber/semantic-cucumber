// Paths are relative to this folder. CommonJS on purpose: the formatter is an ES module, the steps are required.
module.exports = {
  default: {
    paths: ['test/integration/features/**/*.feature'],
    requireModule: ['tsx/cjs'],
    require: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
    format: ['summary'],
    formatOptions: { snippetInterface: 'async-await' },
  },
};
