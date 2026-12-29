import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runOf } from '../../../../../tools/report-mutations/expectations';
import { uncalledStubsInCheck, uncalledStubsInRunConsole } from '../../../../../tools/report-mutations/printed-outputs';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// A project that empties the journal of the mock server in its own After, as many do between scenarios: Cucumber
// plays it before the After of the library. The route of the label cancellation is called once before its stub is set
// up: the mark of the stub then counts one call, which the emptied journal no longer holds.
const CANCELLED = 'An order cancelled before the hand-over is not shipped';
const STEPS_IMPORT = "import { Given, immediately, Then, throughout, When, within, type MessageDelivery } from '@semantic-cucumber/cucumber';\n";
const PARTNERS = "process.env['PARTNERS_URL'] ?? 'http://localhost:9091'";
const EMPTYING_THE_JOURNAL = `import { After, Given as PlainGiven } from '@cucumber/cucumber';
After(async () => {
  await fetch(\`\${${PARTNERS}}/__admin/requests\`, { method: 'DELETE' });
});
PlainGiven('an earlier label was cancelled at the carrier', async () => {
  await fetch(\`\${${PARTNERS}}/labels/TRK-0\`, { method: 'DELETE' });
});
`;
const STUBBING_THE_CANCELLATION = '    And the carrier accepts to cancel the label "TRK-1"\n';

const shipping = reportMutations('apps/demo-shop/shipping', { stack: 'mysql,kafka' });
const emptiedByTheProject = shipping.editedTogether([
  { file: 'steps/shipping.steps.ts', replacements: [[STEPS_IMPORT, `${STEPS_IMPORT}${EMPTYING_THE_JOURNAL}`]] },
  {
    file: 'features/shipping/cancelled-order.feature',
    replacements: [[STUBBING_THE_CANCELLATION, `    And an earlier label was cancelled at the carrier\n${STUBBING_THE_CANCELLATION}`]],
  },
]);

beforeAll(() => shipping.play(), 20 * 60_000);
afterAll(() => shipping.cleanUp());

describe('a mock never called, in a project that empties the journal of the mock server in its After', () => {
  it('is named a mock never called, in the report', () => {
    const { run } = runOf({ model: emptiedByTheProject.report, scenario: CANCELLED });

    expect(run.status).toBe('passed');
    expect(run.uncalledStubs ?? []).toEqual(['carrier:labels:cancelLabel']);
  });

  it('is named a mock never called, at the end of the run and by check', () => {
    const { runConsole, check } = emptiedByTheProject.printed;

    expect(uncalledStubsInRunConsole(runConsole).named.has(CANCELLED)).toBe(true);
    expect(uncalledStubsInCheck(check).named.has(CANCELLED)).toBe(true);
  });
});
