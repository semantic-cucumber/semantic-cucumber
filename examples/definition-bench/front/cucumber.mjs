// Paths are relative to this project. The service of the bench serves the pages (../docker-compose.yml).
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary', 'json:reports/cucumber.json'],
};
