import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../tools/report-mutations/report-suite';
import { holesOf, runOf } from '../../../../tools/report-mutations/expectations';
import { reportScreensOf } from '../../../../tools/report-views/screens';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../tools/report-mutations/ways-forward';
import { departuresFromTheReference } from '../../../../tools/report-mutations/reference-screens';

const bench = reportMutations('examples/technical-bench');

// bus/across-topics.feature: its last Then reads the slice derived from the two topics read together.
const readingNeverChecked = bench.mutate('A reading is found on the bus without naming its topic').without.Then.Fact('the bus carries a message about the sensor "cellar"');

// features/http/responses.feature, steps/http.steps.ts: the check no longer reads the table of its step.
const tableLeftUnread = bench.edited('steps/http.steps.ts', [
  [
    "(result, { table }) =>\n  result.headers.should.satisfy((headers) => assert.deepEqual(headers['set-cookie'], table.hashes().map(({ cookie }) => cookie))),",
    "(result) =>\n  result.headers.should.satisfy((headers) => assert.ok(headers['set-cookie'])),",
  ],
]);

// The use case follows the redirect its scenario reads.
const redirectFollowed = bench.edited('semantics/domains/http/use-cases.ts', [
  [
    "path: '/exports/latest.csv' },\n    access: 'authenticated',\n    exec: (http) => http.call(),",
    "path: '/exports/latest.csv' },\n    access: 'authenticated',\n    exec: (http) => http.call({ followRedirects: true }),",
  ],
]);

beforeAll(() => bench.play(), 10 * 60_000);
afterAll(() => bench.cleanUp());

describe('the screens of the suite as written', () => {
  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('examples-technical-bench', bench.asPlayed)).toEqual([]);
  });
});

// Derived from the sources alone by a neutral agent. The analysis reads every feature of test/integration, those the
// profile leaves out of the run included: 30 scenarios (written-in-french.feature:16 counts its two examples). Three are
// to migrate: the raw Then of steps/reloaded-mappings.steps.ts:30 in both scenarios of reloaded-mappings.feature, and
// the two Whens of push/live-channel.feature:19-20. Every use case is reserved to a signed-in caller and no route has a
// parameter: eighteen owe their unauthenticated case, and the live channel, played only by that scenario of several
// Whens, owes its nominal case too, 21 in all; sixteen prove their nominal case alone. call-no-stub-answers.feature asks
// the carrier for a token no step prepared, the one test gap. No route inventory: no card for the routes.
// The export answered by a redirect owes its nominal case as well: a 302 proves none.
describe('the call to action of the home', () => {
  it('asks to write the missing cases, to fill the one test gap, to migrate three scenarios, and to test beyond the nominal case', () => {
    expect(backWaysForwardShown(bench.report)).toEqual([
      { kind: 'cases', count: 21 },
      { kind: 'holes', count: 1 },
      { kind: 'incomplete', count: 3 },
      { kind: 'shallow', count: 16 },
    ]);
  });

  it('names on the sheet of the test gap the scenario that called the carrier unmocked', () => {
    expect(guidanceItemsShown(bench.report, 'unmockedQuery')).toEqual([{ label: 'The carrier is asked for a token no step prepared', detail: expect.stringContaining('carrier') }]);
  });

  it('counts on the sheet of the scenarios to migrate each reason apart', () => {
    expect(guidanceItemsShown(bench.report, 'incomplete')).toEqual([
      { label: 'a classic step', detail: '2' },
      { label: 'several Whens', detail: '1' },
    ]);
  });
});

describe('a slice derived from the topics of a bus read together', () => {
  // bus/avro.feature: its Thens read the topic of the readings, the only one the act publishes on.
  it('is not denounced when a phrase read the topic that carried the message', () => {
    for (const subject of bench.scenario('An Avro message reaches the decode byte for byte, with its key and headers').inRuns()) expect(holesOf(subject)).toEqual([]);
  });

  it('keeps what the slice read under the view of its topics, not under the name that gathered them', () => {
    const subjects = bench.scenario('A reading is found on the bus without naming its topic').inRuns();
    const kept = subjects.flatMap((subject) => (runOf(subject).run.observedEffects ?? []).map((effect) => effect.systemKey));
    expect(kept).toContain('bus:readings');
    expect(kept).not.toContain('bus:sensors');
  });

  it('credits the topics when a phrase read it', () => {
    for (const subject of bench.scenario('A reading is found on the bus without naming its topic').inRuns()) expect(holesOf(subject)).toEqual([]);
  });

  it('leaves one unverified effect, on the topic that carried the message, when no phrase read it', () => {
    expect(readingNeverChecked).toShowHole('bus:readings');
    for (const { mutant } of readingNeverChecked.inRuns()) expect(holesOf(mutant)).toHaveLength(1);
  });
});

describe('a feature written in French', () => {
  // http/written-in-french.feature: Soit, Quand, Alors, Et, Et.
  it('gives each step the role its keyword tells, as an English feature does', () => {
    for (const subject of bench.scenario("La clé d'API de l'acteur et la query de l'appel arrivent au service").inRuns()) {
      expect(runOf(subject).entry.gherkin.map((step) => step.role)).toEqual(['context', 'action', 'outcome', 'outcome', 'outcome']);
    }
  });
});

// steps/http.steps.ts: the APIs hand their token through one helper, which receives the operation it mocks. The use
// case plays in features/http/shared-route.feature alone, whose steps hand the tokens of the catalog and the payments.
describe('a use case whose tokens are mocked through a helper that receives the operation', () => {
  it('depends on each API the steps hand to the helper, and on no system named after its parameter', () => {
    const sheets = (reportScreensOf(bench.report, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly dependencies?: { readonly entries: readonly { readonly system: string }[] } }> }).sheets;
    const systems = (Object.entries(sheets).find(([name]) => name.startsWith('Ask each external API for its token'))?.[1].dependencies?.entries ?? []).map((entry) => entry.system);

    expect([...systems].sort()).toEqual(['catalog:tokens', 'payments:tokens']);
  });
});

describe('the table of a step', () => {
  const COOKIES = 'Every Set-Cookie of a response is kept';

  it('passes read and compared', () => {
    expect(runOf({ model: bench.report, scenario: COOKIES }).run.status).toBe('passed');
  });

  it('fails the step when no callback reads it, whatever the table says', () => {
    const { run } = runOf({ model: tableLeftUnread.report, scenario: COOKIES });

    expect(run.status).toBe('failed');
    expect(run.steps?.find((step) => step.status === 'failed')?.message).toMatch(/is played with a DataTable, but no callback reads it/);
  });
});

describe('a route answering by a redirect', () => {
  const REDIRECT = 'A redirect is read as itself';

  it('is read as the redirect, its location among the headers', () => {
    expect(runOf({ model: bench.report, scenario: REDIRECT }).run.status).toBe('passed');
  });

  // The actor's key travels in the query, which the address redirected to does not carry: hence a 401.
  it('followed, gives the response of the address it leads to, which fails the status expected', () => {
    const { run } = runOf({ model: redirectFollowed.report, scenario: REDIRECT });

    expect(run.status).toBe('failed');
    expect(run.steps?.find((step) => step.status === 'failed')?.message).toContain('Expected HTTP status 302, got 401');
  });
});
