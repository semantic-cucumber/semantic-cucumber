import { describe, expect, it } from 'vitest';
import { buildExecution, scenarioTally, scenarioTallyOf, withReferenceFeatures, type ScenarioRun } from '../../../../src/model/facts/run/execution';

describe('buildExecution', () => {
  const runs: readonly ScenarioRun[] = [
    { feature: 'a.feature', scenario: 'passe', line: 3, status: 'passed', durationMs: 10 },
    { feature: 'a.feature', scenario: 'échoue', line: 3, status: 'failed', durationMs: 5 },
    { feature: 'b.feature', scenario: 'à faire', line: 3, status: 'pending', durationMs: 0 },
    { feature: 'b.feature', scenario: 'inconnu', line: 3, status: 'undefined', durationMs: 0 },
  ];

  it('says a run Cucumber played without strict mode, and nothing of a strict one', () => {
    expect(buildExecution(runs.map((run) => ({ ...run, notStrict: true as const }))).summary).toMatchObject({ notStrict: true });
    expect(buildExecution(runs).summary).not.toHaveProperty('notStrict');
  });

  it('says a run played outside semantic-cucumber run, and nothing of one it played or one written before it was said', () => {
    expect(buildExecution(runs.map((run) => ({ ...run, playedOutsideRun: true as const }))).summary).toMatchObject({ playedOutsideRun: true });
    expect(buildExecution(runs).summary).not.toHaveProperty('playedOutsideRun');
  });

  it('dates the run by the latest end its scenarios carry, and none for a run written by an older version', () => {
    const dated: readonly ScenarioRun[] = [
      { feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, endedAt: 1_000 },
      { feature: 'a.feature', scenario: 'two', line: 5, status: 'passed', durationMs: 1, endedAt: 3_000 },
    ];

    expect(buildExecution(dated).summary.endedAt).toBe(3_000);
    expect(buildExecution(runs).summary.endedAt).toBeUndefined();
  });

  it('keeps the application routes each scenario called, for the box of a scenario not migrated yet', () => {
    const called: ScenarioRun = { feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, sutCalls: [{ method: 'DELETE', path: '/v1/reservations/expired' }] };

    expect(Object.values(buildExecution([called]).byScenario)[0]?.sutCalls).toEqual([{ method: 'DELETE', path: '/v1/reservations/expired' }]);
  });

  it("says the run recorded no call to the application when its infra gave no address of it, and nothing otherwise", () => {
    const unrecorded: ScenarioRun = { feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, sutCallsUnrecorded: true };

    expect(buildExecution([unrecorded]).sutCallsUnrecorded).toBe(true);
    expect(buildExecution(runs)).not.toHaveProperty('sutCallsUnrecorded');
  });

  it('names the stacks the runs played on, each once', () => {
    const onStacks: readonly ScenarioRun[] = [
      { feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, stack: 'postgres + mongo' },
      { feature: 'a.feature', scenario: 'two', line: 3, status: 'passed', durationMs: 1, stack: 'postgres + mongo' },
    ];
    expect(buildExecution(onStacks).stacks).toEqual(['postgres + mongo']);
  });

  it('keeps what the run says it played of the suite', () => {
    const notStarted: readonly ScenarioRun[] = [{ feature: 'a.feature', scenario: 'one', line: 3, status: 'skipped', durationMs: 0, notStarted: true }];
    expect(buildExecution(notStarted).byScenario['a.feature:3|one']).toMatchObject({ status: 'skipped', notStarted: true });
    const chosen: readonly ScenarioRun[] = [{ feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, suitePlayed: 'part' }];

    expect(buildExecution(chosen).suitePlayed).toBe('part');
  });

  it('says how many of the declared scenarios a filtered run played, its variants apart', () => {
    const filter = { tags: '@migrated', declared: 5 };
    const filtered: readonly ScenarioRun[] = [
      { feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, stack: 'rabbit', filter },
      { feature: 'a.feature', scenario: 'two', line: 3, status: 'failed', durationMs: 1, stack: 'rabbit', filter },
      { feature: 'a.feature', scenario: 'three', line: 3, status: 'passed', durationMs: 1, stack: 'rabbit', filter },
      { feature: 'a.feature', scenario: 'three · via ui', line: 3, status: 'passed', durationMs: 1, stack: 'rabbit', filter },
    ];
    expect(buildExecution(filtered).filter).toEqual({ tags: '@migrated', declared: 5, played: 3 });
  });

  it('says nothing of a filter for a run that played the whole suite', () => {
    expect(buildExecution(runs).filter).toBeUndefined();
  });

  it('names no stack for a run played without one', () => {
    expect(buildExecution(runs).stacks).toBeUndefined();
  });

  it('indexes each scenario by its key', () => {
    const { byScenario } = buildExecution(runs);
    expect(byScenario['a.feature:3|passe']).toEqual({ status: 'passed', durationMs: 10 });
    expect(byScenario['a.feature:3|échoue']?.status).toBe('failed');
  });

  it('carries the silent effects into the index, and leaves them out when there are none', () => {
    const withSilent: readonly ScenarioRun[] = [
      {
        feature: 'a.feature',
        line: 3,
        scenario: 'muet',
        status: 'passed',
        durationMs: 3,
        silentEffects: [{ system: 'customers', change: { kind: 'entries', count: 1 }, samples: ['{}'] }],
      },
      { feature: 'a.feature', scenario: 'propre', line: 3, status: 'passed', durationMs: 3, silentEffects: [] },
    ];
    const { byScenario } = buildExecution(withSilent);

    expect(byScenario['a.feature:3|muet']?.silentEffects).toEqual([
      { system: 'customers', change: { kind: 'entries', count: 1 }, samples: ['{}'] },
    ]);
    expect(byScenario['a.feature:3|propre']).not.toHaveProperty('silentEffects');
  });

  // 057: the frozen model alone must tell the stubs a scenario posed and never called.
  it('carries the stubs never called into the index, and leaves them out when there are none', () => {
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'stubbed', line: 3, status: 'passed', durationMs: 3, uncalledStubs: ['customers:profile:readCustomer'] },
      { feature: 'a.feature', scenario: 'called', line: 9, status: 'passed', durationMs: 3, uncalledStubs: [] },
    ]);

    expect(byScenario['a.feature:3|stubbed']?.uncalledStubs).toEqual(['customers:profile:readCustomer']);
    expect(byScenario['a.feature:9|called']).not.toHaveProperty('uncalledStubs');
  });

  // d27: the frozen model alone must tell which operations of a system down the act met.
  it('carries the systems down and the operations the act met of them into the index, and leaves them out when there are none', () => {
    const outages = [{ system: 'inventory:reservations', met: ['inventory:reservations:reserveStock'] }, { system: 'catalog:products', met: [] }];
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'down', line: 3, status: 'passed', durationMs: 3, outages },
      { feature: 'a.feature', scenario: 'up', line: 9, status: 'passed', durationMs: 3 },
    ]);

    expect(byScenario['a.feature:3|down']?.outages).toEqual(outages);
    expect(byScenario['a.feature:9|up']).not.toHaveProperty('outages');
  });

  it('carries the undeclared tables an act wrote into the index, and leaves them out when there are none', () => {
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'writes', line: 3, status: 'passed', durationMs: 3, undeclaredTables: [{ database: 'default', table: 'order_history', countChange: 1 }] },
      { feature: 'a.feature', scenario: 'clean', line: 9, status: 'passed', durationMs: 3, undeclaredTables: [] },
    ]);

    expect(byScenario['a.feature:3|writes']?.undeclaredTables).toEqual([{ database: 'default', table: 'order_history', countChange: 1 }]);
    expect(byScenario['a.feature:9|clean']).not.toHaveProperty('undeclaredTables');
  });

  it('carries what each step touched into the index, for a run with --observe only', () => {
    const observed = {
      steps: [
        {
          line: 11,
          text: 'the order "s1" has no owner',
          phase: 'given' as const,
          fromBackground: false,
          touched: [{ kind: 'row' as const, database: 'default', table: 'orders', change: 'created' as const, key: { id: 's1' }, after: { id: 's1' } }],
        },
      ],
    };
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'observed', line: 10, status: 'passed', durationMs: 3, observed },
      { feature: 'a.feature', scenario: 'played', line: 20, status: 'passed', durationMs: 3 },
    ]);

    expect(byScenario['a.feature:10|observed']?.observed).toEqual(observed);
    expect(byScenario['a.feature:20|played']).not.toHaveProperty('observed');
  });

  it('carries the undeclared calls an act made into the index, and leaves them out when there are none', () => {
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'calls', line: 3, status: 'passed', durationMs: 3, undeclaredCalls: [{ method: 'GET', path: '/setups/s1', count: 1 }] },
      { feature: 'a.feature', scenario: 'clean', line: 9, status: 'passed', durationMs: 3, undeclaredCalls: [] },
    ]);

    expect(byScenario['a.feature:3|calls']?.undeclaredCalls).toEqual([{ method: 'GET', path: '/setups/s1', count: 1 }]);
    expect(byScenario['a.feature:9|clean']).not.toHaveProperty('undeclaredCalls');
  });

  it('carries the calls each declared operation received into the index, even none, absent when the run could not tell (d20)', () => {
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'calls', line: 3, status: 'passed', durationMs: 3, outboundCalls: [{ operation: 'inventory:readStock', count: 2 }] },
      { feature: 'a.feature', scenario: 'quiet', line: 9, status: 'passed', durationMs: 3, outboundCalls: [] },
      { feature: 'a.feature', scenario: 'unknown', line: 15, status: 'passed', durationMs: 3 },
    ]);

    expect(byScenario['a.feature:3|calls']?.outboundCalls).toEqual([{ operation: 'inventory:readStock', count: 2 }]);
    expect(byScenario['a.feature:9|quiet']?.outboundCalls).toEqual([]);
    expect(byScenario['a.feature:15|unknown']).not.toHaveProperty('outboundCalls');
  });

  it('carries the act calls a static mapping served into the index, and nothing when there are none', () => {
    const served = [{ operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1, samples: [] }];
    const { byScenario } = buildExecution([
      { feature: 'a.feature', scenario: 'relies', line: 3, status: 'passed', durationMs: 3, staticCalls: served },
      { feature: 'a.feature', scenario: 'prepares', line: 9, status: 'passed', durationMs: 3 },
    ]);

    expect(byScenario['a.feature:3|relies']?.staticCalls).toEqual(served);
    expect(byScenario['a.feature:9|prepares']).not.toHaveProperty('staticCalls');
  });

  it('carries the incoming exchanges into the index, and leaves them out when there are none', () => {
    const withRequests: readonly ScenarioRun[] = [
      {
        feature: 'a.feature',
        line: 3,
        scenario: 'appelle',
        status: 'passed',
        durationMs: 3,
        requests: [{ method: 'POST', path: '/v1/x', request: '{"a":1}', response: '{"status":200}' }],
      },
      { feature: 'a.feature', scenario: 'muet', line: 3, status: 'passed', durationMs: 3, requests: [] },
    ];
    const { byScenario } = buildExecution(withRequests);

    expect(byScenario['a.feature:3|appelle']?.requests).toEqual([
      { method: 'POST', path: '/v1/x', request: '{"a":1}', response: '{"status":200}' },
    ]);
    expect(byScenario['a.feature:3|muet']).not.toHaveProperty('requests');
  });

  it('aggregates the summary, undefined/ambiguous/unknown counting as "other"', () => {
    expect(buildExecution(runs).summary).toEqual({
      passed: 1,
      failed: 1,
      pending: 1,
      skipped: 0,
      other: 1,
      total: 4,
      variants: 0,
      durationMs: 15,
      scenarios: { passed: 1, failed: 1, other: 1, unfinished: 1, byStatus: { undefined: 1, pending: 1 }, total: 4 },
    });
  });

  describe('the count per scenario', () => {
    it('counts once a scenario played on several stacks, green only if it passes everywhere', () => {
      const stacks: readonly ScenarioRun[] = [
        { feature: 'a.feature', scenario: 'Restock', line: 3, status: 'passed', durationMs: 1, stack: 'mysql' },
        { feature: 'a.feature', scenario: 'Restock', line: 3, status: 'passed', durationMs: 1, stack: 'postgres' },
        { feature: 'a.feature', scenario: 'Sell', line: 9, status: 'passed', durationMs: 1, stack: 'mysql' },
        { feature: 'a.feature', scenario: 'Sell', line: 9, status: 'undefined', durationMs: 1, stack: 'postgres' },
      ];

      expect(scenarioTally(stacks)).toEqual({ passed: 1, failed: 0, other: 1, byStatus: { undefined: 1 }, total: 2 });
    });

    it('names each status a scenario that neither passed nor failed ended on, the gravest of its executions', () => {
      const mixed: readonly ScenarioRun[] = [
        { feature: 'a.feature', scenario: 'Restock', line: 3, status: 'skipped', durationMs: 1, stack: 'mysql' },
        { feature: 'a.feature', scenario: 'Restock', line: 3, status: 'ambiguous', durationMs: 1, stack: 'postgres' },
        { feature: 'a.feature', scenario: 'Sell', line: 9, status: 'pending', durationMs: 1 },
        { feature: 'a.feature', scenario: 'Ship', line: 12, status: 'skipped', durationMs: 1 },
        { feature: 'a.feature', scenario: 'Pay', line: 15, status: 'unknown', durationMs: 1 },
      ];

      expect(scenarioTally(mixed)).toEqual({ passed: 0, failed: 0, other: 2, unfinished: 2, byStatus: { ambiguous: 1, unknown: 1, pending: 1, skipped: 1 }, total: 4 });
    });

    it('reads back a model frozen before it by counting its executions', () => {
      expect(scenarioTallyOf({ passed: 5, failed: 1, total: 7 })).toEqual({ passed: 5, failed: 1, other: 0, total: 7 });
    });
  });

  describe('the ways', () => {
    const withVariants: readonly ScenarioRun[] = [
      { feature: 'a.feature', scenario: 'Ouvrir', line: 3, status: 'passed', durationMs: 1 },
      { feature: 'a.feature', scenario: 'Ouvrir · via the tab', line: 3, status: 'failed', durationMs: 1 },
      { feature: 'a.feature', scenario: 'Ouvrir · via the link', line: 3, status: 'passed', durationMs: 1 },
    ];

    it('keeps each variant as an execution of its own, under its own key', () => {
      expect(buildExecution(withVariants).byScenario['a.feature:3|Ouvrir · via the tab']?.status).toBe('failed');
    });

    it('ties the variants to the scenario they replay, with their status', () => {
      expect(buildExecution(withVariants).variants).toEqual({
        'a.feature:3|Ouvrir': [
          { way: 'the tab', key: 'a.feature:3|Ouvrir · via the tab', status: 'failed' },
          { way: 'the link', key: 'a.feature:3|Ouvrir · via the link', status: 'passed' },
        ],
      });
    });

    it('counts the executions and, among them, the variants', () => {
      expect(buildExecution(withVariants).summary).toMatchObject({ total: 3, variants: 2 });
    });

    it('counts a scenario once, red as soon as one of its ways fails', () => {
      expect(buildExecution(withVariants).summary.scenarios).toEqual({ passed: 0, failed: 1, other: 0, total: 1 });
    });

    it('keeps two homonymous scenarios of one file apart by their line', () => {
      const homonyms: readonly ScenarioRun[] = [
        { feature: 'a.feature', scenario: 'Same name', line: 15, status: 'passed', durationMs: 1 },
        { feature: 'a.feature', scenario: 'Same name', line: 66, status: 'failed', durationMs: 1 },
      ];
      const { byScenario } = buildExecution(homonyms);
      expect(byScenario['a.feature:15|Same name']?.status).toBe('passed');
      expect(byScenario['a.feature:66|Same name']?.status).toBe('failed');
    });

    it('announces no variant when no way was played', () => {
      expect(buildExecution(runs)).not.toHaveProperty('variants');
    });
  });
});

describe('withReferenceFeatures', () => {
  it('gives a variant the feature of the scenario it replays', () => {
    const runs: readonly ScenarioRun[] = [
      { feature: 'features/tasks/open.feature', scenario: 'Ouvrir', line: 3, status: 'passed', durationMs: 1 },
      { feature: '../../tmp/semantic-ways-x/0/tasks/open.feature', scenario: 'Ouvrir · via the tab', line: 3, status: 'passed', durationMs: 1 },
    ];

    expect(withReferenceFeatures(runs).map((run) => run.feature)).toEqual(['features/tasks/open.feature', 'features/tasks/open.feature']);
  });

  it('leaves a variant without reference where it ran', () => {
    const runs: readonly ScenarioRun[] = [{ feature: '/tmp/0/open.feature', scenario: 'Ouvrir · via the tab', line: 3, status: 'passed', durationMs: 1 }];

    expect(withReferenceFeatures(runs)[0]?.feature).toBe('/tmp/0/open.feature');
  });
});

describe('buildExecution — the other reactions of an event', () => {
  it('carries them on the scenario, apart from its unasserted effects', () => {
    const otherReactions = [{ system: 'mail:outbox', systemKey: 'mail:outbox', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const run = { feature: 'f.feature', scenario: 'A new customer is welcomed', line: 3, status: 'passed' as const, durationMs: 1, otherReactions };

    const entry = Object.values(buildExecution([run]).byScenario)[0];

    expect(entry?.otherReactions).toEqual(otherReactions);
    expect(entry?.silentEffects).toBeUndefined();
  });
});

describe('buildExecution — what a state check read on screen', () => {
  it('carries it on the scenario, apart from what changed', () => {
    const screenReads = [{ system: 'dom:account::addresses', systemKey: 'dom:account::addresses', change: { kind: 'entries' as const, count: 0 }, samples: [] }];
    const run = { feature: 'f.feature', scenario: 'The addresses show', line: 3, status: 'passed' as const, durationMs: 1, screenReads };

    const entry = Object.values(buildExecution([run]).byScenario)[0];

    expect(entry?.screenReads).toEqual(screenReads);
    expect(entry?.observedEffects).toBeUndefined();
  });
});
