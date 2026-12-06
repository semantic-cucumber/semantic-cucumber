export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/!(*.test).ts', 'test/integration/support/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['progress', 'summary'],
  strict: true,
};
