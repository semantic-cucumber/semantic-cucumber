// Paths are relative to this example (npm run -w runs here).
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary', 'json:reports/cucumber.json'],
};
