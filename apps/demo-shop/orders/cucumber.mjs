// Paths are relative to this service (npm run -w runs here). TypeScript is
// transpiled by tsx (NODE_OPTIONS=--import tsx), as for the front suite.
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary'],
  formatOptions: { snippetInterface: 'async-await' },
};
