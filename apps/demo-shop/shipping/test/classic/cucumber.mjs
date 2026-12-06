// The features are the semantic suite's own: both suites play the same Gherkin, word for word.
export default {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/classic/support/**/*.ts', 'test/classic/steps/**/*.ts'],
  format: ['summary'],
};
