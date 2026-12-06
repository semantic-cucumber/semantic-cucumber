import { describe, expect, it } from 'vitest';
import { backGuidanceSheetOf, type BackGuidanceReading } from '../../../../../../../src/report/pages/run-report/back/home/guidance/back-guidance';
import type { WayCoverage } from '../../../../../../../src/model/judgements/project/coverage/way-coverage';

const run = (scenario: string, status?: string) => ({ scenario, scenarioKey: `key:${scenario}`, key: `key:${scenario}`, ...(status === undefined ? {} : { status }) });

const reading: BackGuidanceReading = {
  ways: [
    {
      step: 'the customer cancels the order',
      ways: [
        { way: 'by the API', isDefault: true, runs: [run('Cancel', 'passed')] },
        { way: 'by the legacy endpoint', isDefault: false, runs: [run('Cancel', 'failed')] },
        { way: 'by the batch', isDefault: false, runs: [] },
      ],
    },
  ] as unknown as WayCoverage[],
  executed: true,
  playedOutsideRun: false,
  migration: { tags: '@migrated', stack: 'postgres', regressions: ['key:Cancel'], ready: ['key:Ship'] },
  matrix: { stacks: ['mysql', 'postgres'], scenarios: { 'key:Pay': { mysql: 'passed', postgres: 'failed' } }, divergent: ['key:Pay'] },
  unwrittenCases: [{ useCase: 'Cancel an order', cases: ['forbidden', 'notFound'] }],
  holes: [{ action: 'Ship an order', gaps: [{ system: 'db:shipments' }, { system: 'kafka:shipped' }] }],
  incompleteness: {
    counts: { unmockedQuery: 0, missedOutage: 1, uncalledMock: 2 } as never,
    scenarios: [
      { key: 'key:Pay', problems: [{ kind: 'uncalledMock', line: 3, detail: 'carrier:labels:create' }, { kind: 'uncalledMock', line: 4, detail: 'carrier:labels:cancel' }, { kind: 'missedOutage', line: 2, detail: 'payments' }] },
      { key: 'key:Ship', problems: [{ kind: 'uncalledMock', line: 9, detail: 'carrier:labels:create' }, { kind: 'classicThen', line: 5 }] },
    ],
  },
  untestedRoutes: [{ method: 'DELETE', path: '/orders/{id}' }],
  toMigrate: { byReason: [{ reason: 'classicStep', count: 3 }] },
  onlyNominal: ['Pay an order'],
  scenarioName: (key) => `scenario ${key}`,
};

const sheet = (kind: string) => backGuidanceSheetOf(kind, reading);

describe('the sheet of a way forward of a back', () => {
  it('names the way forward, explains it, and says how to lift it', () => {
    expect(sheet('cases')).toMatchObject({
      title: { key: 'cta.cases.verb' },
      explanation: { key: 'guide.cases.explanation' },
      resolution: { key: 'guide.cases.resolution' },
    });
  });

  it('shares the texts of the front for the ways of doing', () => {
    expect([sheet('broken').explanation, sheet('unplayed').explanation]).toEqual([{ key: 'guide.failingWays.explanation' }, { key: 'guide.unprovenWays.explanation' }]);
  });

  it('lists the ways that failed, each opening its failed run through the way, and those never played', () => {
    expect([sheet('broken').items, sheet('unplayed').items]).toEqual([
      [
        {
          label: { key: 'guide.way', params: { way: 'by the legacy endpoint', step: 'the customer cancels the order' } },
          detail: { list: ['Cancel'], as: 'comma' },
          opens: { kind: 'scenario', key: 'key:Cancel', way: 'by the legacy endpoint' },
        },
      ],
      [{ label: { key: 'guide.way', params: { way: 'by the batch', step: 'the customer cancels the order' } }, detail: { key: 'guide.unprovenWays.cause.notReplayed' }, opens: null }],
    ]);
  });

  it('says the command is why no way was played, for a run semantic-cucumber run did not play', () => {
    const outside = backGuidanceSheetOf('unplayed', { ...reading, playedOutsideRun: true });

    expect([outside.explanation, outside.resolution, outside.items.map((item) => item.detail)]).toEqual([
      { key: 'guide.unprovenWays.outsideRun.explanation' },
      { key: 'guide.unprovenWays.outsideRun.resolution' },
      [{ key: 'guide.unprovenWays.cause.outsideRun' }],
    ]);
  });

  it('lists the regressions of the migration and the scenarios ready for it, with the stack and the tag', () => {
    expect([sheet('migrationBroken').items, sheet('migrationReady').items]).toEqual([
      [{ label: 'scenario key:Cancel', detail: 'postgres', opens: { kind: 'scenario', key: 'key:Cancel', way: '' } }],
      [{ label: 'scenario key:Ship', detail: '@migrated', opens: { kind: 'scenario', key: 'key:Ship', way: '' } }],
    ]);
  });

  it('lists the divergent scenarios with their status on each stack', () => {
    expect(sheet('divergent').items).toEqual([
      {
        label: 'scenario key:Pay',
        detail: { list: [{ key: 'guide.divergent.onStack', params: { stack: 'mysql', status: { key: 'status.passed' } } }, { key: 'guide.divergent.onStack', params: { stack: 'postgres', status: { key: 'status.failed' } } }], as: 'comma' },
        opens: { kind: 'scenario', key: 'key:Pay', way: '' },
      },
    ]);
  });

  it('lists by use case the expected cases without a scenario, and the use cases testing only the nominal one, each opening its sheet', () => {
    expect([sheet('cases').items, sheet('shallow').items]).toEqual([
      [{ label: 'Cancel an order', detail: { list: [{ key: 'case.forbidden' }, { key: 'case.notFound' }], as: 'comma' }, opens: { kind: 'useCase', name: 'Cancel an order' } }],
      [{ label: 'Pay an order', detail: null, opens: { kind: 'useCase', name: 'Pay an order' } }],
    ]);
  });

  it('names the trigger the cases are missing on, when the use case has several', () => {
    const triggered = backGuidanceSheetOf('cases', { ...reading, unwrittenCases: [{ useCase: 'Cancel an order', cases: ['notFound'], trigger: 'legacy' }] });

    expect(triggered.items).toEqual([
      {
        label: 'Cancel an order',
        detail: { list: [{ key: 'case.notFound' }, { key: 'guide.cases.byTrigger', params: { trigger: 'legacy' } }], as: 'comma' },
        opens: { kind: 'useCase', name: 'Cancel an order' },
      },
    ]);
  });

  it('lists the scenarios of a test gap with what each is reproached with, and leads to the incomplete view of its kind', () => {
    expect(sheet('uncalledMock')).toEqual({
      title: { key: 'incomplete.kind.uncalledMock' },
      explanation: { key: 'guide.uncalledMock.explanation' },
      resolution: { key: 'guide.uncalledMock.resolution' },
      items: [
        { label: 'scenario key:Pay', detail: { list: ['carrier:labels:create', 'carrier:labels:cancel'], as: 'comma' }, opens: { kind: 'scenario', key: 'key:Pay', way: '' } },
        { label: 'scenario key:Ship', detail: { list: ['carrier:labels:create'], as: 'comma' }, opens: { kind: 'scenario', key: 'key:Ship', way: '' } },
      ],
      go: { label: { key: 'cta.incomplete.go' }, to: { kind: 'incomplete', problem: 'uncalledMock' } },
      others: [
        { label: { key: 'testGap.holes', params: { count: 2 } }, sheet: 'holes' },
        { label: { key: 'testGap.missedOutage', params: { count: 1 } }, sheet: 'missedOutage' },
      ],
    });
  });

  it('opens a scenario on the way its gap showed in, when its default way did not show it', () => {
    const inWays = (ways: readonly string[]) =>
      backGuidanceSheetOf('uncalledMock', { ...reading, incompleteness: { counts: {} as never, scenarios: [{ key: 'key:Cancel', problems: [{ kind: 'uncalledMock', line: 3, detail: 'carrier', ways }] }] } }).items[0];

    expect(inWays(['by the legacy endpoint'])).toMatchObject({ detail: { list: ['carrier (via by the legacy endpoint)'] }, opens: { way: 'by the legacy endpoint' } });
    expect(inWays(['by the API'])).toMatchObject({ opens: { way: '' } });
  });

  it('names the other test gaps on the sheet of the effects, and none on the sheet of another way forward', () => {
    expect(sheet('holes').others?.map((other) => other.sheet)).toEqual(['missedOutage', 'uncalledMock']);
    expect(sheet('cases').others).toEqual([]);
  });

  it('lists the effects no scenario checks by use case, and leads to the holes', () => {
    expect(sheet('holes')).toMatchObject({
      items: [{ label: 'Ship an order', detail: { list: ['db:shipments', 'kafka:shipped'], as: 'comma' }, opens: { kind: 'useCase', name: 'Ship an order' } }],
      go: { label: { key: 'cta.holes.go' }, to: { kind: 'track', track: 'holes' } },
    });
  });

  it('lists the routes no use case declares, and the scenarios to migrate by reason', () => {
    expect([sheet('routes').items, sheet('incomplete').items]).toEqual([
      [{ label: 'DELETE /orders/{id}', detail: null, opens: null }],
      [{ label: { key: 'guide.incomplete.reason.classicStep' }, detail: '3', opens: null }],
    ]);
  });
});
