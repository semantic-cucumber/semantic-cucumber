import { describe, expect, it } from 'vitest';
import { benchScreens } from './bench';
import { departuresFrom } from './references';

/**
 * A net, not an oracle: the reference is an output of the report. It says a screen changed, never that it is right, and
 * no other test takes an expected value from it. A departure wanted, `write-bench` writes the reference again
 * (`npx vite-node --config vitest.config.ts tools/report-views/cli.ts write-bench`) and it goes with the commit.
 */
describe('what each screen of the report receives from the models of the bench', () => {
  it.each(benchScreens())('is what its reference holds, for $name', ({ reference, screens }) => {
    expect(departuresFrom(reference, screens).slice(0, 40)).toEqual([]);
  });
});
