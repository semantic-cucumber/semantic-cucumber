// Paths are relative to this example (npm run -w runs here).
const suite = {
  paths: ['test/integration/features/**/*.feature'],
  import: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'],
  format: ['summary'],
  formatOptions: { snippetInterface: 'async-await' },
};

// The cut ends the push channel for the rest of the run, and the failing way and the refused channel fail on purpose:
// each is played alone, by test/expect-cut.ts, test/expect-failing-way.ts and test/expect-refused-channel.ts.
export default { ...suite, tags: 'not @cut and not @failing-way and not @refused-channel' };

export const cut = { ...suite, tags: '@cut' };

export const failingWay = { ...suite, tags: '@failing-way' };

export const refusedChannel = { ...suite, tags: '@refused-channel' };
