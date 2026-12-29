import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { unprovenCauseOf, unprovenWaysOf } from '../../../../../packages/cucumber/src/model/judgements/project/coverage/way-judgements';
import { homeViewOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { evidenceByScenario, holesOf, notPlayedCasesOf } from '../../../../../tools/report-mutations/incomplete-run-readings';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';

// A run of the whole orders service whose project skips one feature by a hook: it stays a run of the whole suite,
// and what the skipped scenarios would have proven stays flagged, with that cause. Read in the sources:
// - features/ordering/place-order.feature holds 11 scenarios, no outline, and plays « Place an order » alone;
// - the only step with other ways of doing, « orders N units of », is written in place-order.feature alone, and
//   declares one other way, the legacy route (steps/ordering.steps.ts);
// - place-order.feature writes the nominal case (201, 200), the caller not signed in (401, lines 80 and 93) and the
//   caller without the right (403, line 87); a scenario through the step with ways writes its cases on the trigger of
//   each way too, the legacy route (case-subjects.ts, `played`), so the same three on both routes;
// - `semantic-cucumber run` writes the variant of a way under the name of its feature: the hook skips it too.
// The suite as written passes, every scenario of it: `ReportSuite.play()` fails otherwise.
const orders = reportMutations('apps/demo-shop/orders');
const integration = 'apps/demo-shop/orders/test/integration';
const skipped = 'ordering/place-order.feature';
const ASSERT_IMPORT = "import assert from 'node:assert/strict';\n";
const SKIPPING_HOOK = "import { Before } from '@cucumber/cucumber';\nBefore(({ pickle }) => (pickle.uri.endsWith('place-order.feature') ? 'skipped' : undefined));\n";
const skippingPlacing = orders.edited('steps/ordering.steps.ts', [[ASSERT_IMPORT, `${ASSERT_IMPORT}${SKIPPING_HOOK}`]]);
// features/ordering/cancel-order.feature: only the two scenarios that cancel a confirmed order check the audit trail,
// the one that cancels an order awaiting stock writes to it without a check.
const AUDITING = ['The customer cancels their order, its stock goes back to inventory', 'Support cancels the order of a customer'];
const SKIPPING_AUDITING = `import { Before } from '@cucumber/cucumber';\nBefore(({ pickle }) => (${JSON.stringify(AUDITING)}.includes(pickle.name) ? 'skipped' : undefined));\n`;
const skippingAuditing = orders.edited('steps/ordering.steps.ts', [[ASSERT_IMPORT, `${ASSERT_IMPORT}${SKIPPING_AUDITING}`]]);

beforeAll(() => orders.play(), 30 * 60_000);
afterAll(() => orders.cleanUp());

const scenariosOf = (feature: string): number => (fs.readFileSync(path.join(integration, 'features', feature), 'utf8').match(/^\s*Scenario:/gm) ?? []).length;

describe('a run of the whole orders service whose project skips one feature by a hook', () => {
  it('says it played the whole suite, and shows no banner of a partial run', () => {
    const model = skippingPlacing.report;

    expect(model.execution?.suitePlayed).toBe('whole');
    expect(model.playedPart).toBeUndefined();
    expect(orders.pageOf(`edited-${skippingPlacing.id}`)).not.toContain('"id":"partialRunBanner"');
  });

  it('holds every scenario of that feature as skipped, and says so at the end of the run', () => {
    const model = skippingPlacing.report;
    const ofTheFeature = Object.entries(model.execution?.byScenario ?? {}).filter(([key]) => key.startsWith(skipped) && !key.includes(' · '));

    expect(ofTheFeature.map(([, run]) => run.status)).toEqual(Array(scenariosOf(skipped)).fill('skipped'));
    expect(orders.printedBy(`edited-${skippingPlacing.id}`).runConsole).toMatch(new RegExp(`\\d+ scenarios passed, ${scenariosOf(skipped)} skipped`));
  });

  it('says of each mock of a skipped scenario that no call was seen as it was skipped, and of no mock that the run left its scenario out', () => {
    const said = evidenceByScenario(upgradedModelOf(skippingPlacing.report));
    const ofSkipped = [...said].filter(([key]) => key.startsWith(skipped));

    expect(ofSkipped.length).toBeGreaterThan(0);
    expect([...new Set(ofSkipped.flatMap(([, evidence]) => [...evidence]))]).toEqual(['skipped']);
    expect([...said.values()].some((evidence) => evidence.has('leftOut'))).toBe(false);
  });

  it('says not played every case the skipped feature writes for the use case it plays', () => {
    expect(notPlayedCasesOf(skippingPlacing.report).filter(([useCase]) => useCase === 'Place an order')).toEqual([
      ['Place an order', 'forbidden', 'current'],
      ['Place an order', 'forbidden', 'legacy'],
      ['Place an order', 'nominal', 'current'],
      ['Place an order', 'nominal', 'legacy'],
      ['Place an order', 'unauthenticated', 'current'],
      ['Place an order', 'unauthenticated', 'legacy'],
    ]);
  });

  it('keeps reproaching the legacy route, its variant skipped, and the default way, whose scenarios were all skipped', () => {
    const model = skippingPlacing.report;
    const unproven = unprovenWaysOf(model.ways, true);
    const rows = (homeViewOf(upgradedModelOf(model)).ways?.cards ?? []).flatMap((card) => card.ways);

    expect(unproven.map((way) => [way.way, unprovenCauseOf(way, false)])).toEqual([['the legacy route', 'variantSkipped']]);
    expect(rows.map((row) => [row.name, row.count, row.countFails])).toEqual([
      ['the current route', { key: 'ways.neverPlayed' }, true],
      ['the legacy route', { key: 'ways.neverPlayed' }, true],
    ]);
  });

  it('asks on its home to play the one way of doing left unproven, and says on its sheet why it was not played', () => {
    expect(backWaysForwardShown(skippingPlacing.report)).toContainEqual({ kind: 'unplayed', count: 1 });
    expect(guidanceItemsShown(skippingPlacing.report, 'unplayed')).toEqual([
      { label: expect.stringContaining('“the legacy route”'), detail: 'not played, as its variant was skipped' },
    ]);
  });
});

// A hook skips them at every run: the audit trail the cancellation of an order awaiting stock writes is checked by none.
describe('a run of the whole orders service whose project skips the scenarios that check the audit trail of a cancellation', () => {
  it('shows the hole on the audit trail of « Cancel an order », which no scenario this project plays checks', () => {
    expect(holesOf(upgradedModelOf(skippingAuditing.report)).filter((hole) => hole.startsWith('Cancel an order ## db:audit'))).toHaveLength(1);
  });

  // No scenario of another use case is skipped, and the suite as written checks every effect it leaves.
  it('shows no hole of any other use case', () => {
    expect(holesOf(upgradedModelOf(skippingAuditing.report)).filter((hole) => !hole.startsWith('Cancel an order ##'))).toEqual([]);
  });
});
