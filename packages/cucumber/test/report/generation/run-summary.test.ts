import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { formatRunSummary, summarizeRun } from '../../../src/report/generation/run-summary';
import { buildSynthesis } from '../../../src/model/judgements/project/synthesis';
import type { ActionEntry } from '../../../src/model/judgements/project/model';
import type { ScopeFinding } from '../../../src/model/judgements/project/cases/scope-reading';
import type { ParameterTypeCoincidence } from '../../../src/analysis/checks/parameter-type-coincidences';

const decidable = (covered: boolean, kind = 'forbidden') => ({ kind, expected: true, applies: true, covered });

type SummarisedModel = Pick<ReportModel, 'synthesis' | 'actions' | 'scopeFindings' | 'systems' | 'corpus' | 'incompleteness'>;

function model(
  actions: readonly { name: string; constant?: string | null; cases: unknown[]; dependencies: unknown[] }[],
  scopeFindings: readonly ScopeFinding[] = [],
  systems: readonly { name: string; observed: boolean }[] = [],
  inheritedScenarios = 0,
): SummarisedModel {
  return {
    synthesis: { score: { coveredCases: 3, totalCases: 10, percent: 30, actions: actions.length, complete: 0 } },
    actions,
    scopeFindings,
    systems,
    corpus: { inheritedScenarios },
    incompleteness: { scenarios: [] },
  } as unknown as SummarisedModel;
}

const run = (scenario: string, silent: boolean, status = 'passed', uncalledStubs?: string[]): ScenarioRun =>
  ({ feature: 'features/shipping/ship.feature', line: 3, scenario, status, uncalledStubs, silentEffects: silent ? [{ system: 'db:shipping', change: {}, samples: [] }] : undefined }) as unknown as ScenarioRun;

const coincidence = (file: string, line: number, rank: number): ParameterTypeCoincidence => ({ type: 'action', group: '(\\S+)', rank, step: '^x$', file, line });

const translate = createTranslator(CATALOGS.en, 'en');

describe('the summary at the end of a run', () => {
  it('names no message in the scope of the score when the service only publishes its messages', () => {
    const publishing = buildSynthesis(
      [{ name: 'Confirm an order', constant: 'confirmOrder', domain: 'orders', cases: [{ kind: 'nominal', expected: true, applies: true, covered: true }], dependencies: [] } as unknown as ActionEntry],
      [],
      [{ id: 'OrderConfirmed', topic: 'orders', domain: 'orders', scenarios: 1, reactions: [], useCases: [], covered: true }],
    );
    const summary = formatRunSummary(summarizeRun({ ...model([]), synthesis: publishing } as unknown as SummarisedModel, []), translate);

    expect(summary).toContain('over 1 use case.');
  });

  it('names the cases never covered and the dependencies never put down per action, the largest gaps first', () => {
    const summary = summarizeRun(
      model([
        {
          name: 'Open',
          cases: [decidable(true), decidable(false, 'notFound'), { ...decidable(false), applies: false }],
          dependencies: [{ system: 'payment-api', failureTested: false }],
        },
        { name: 'Close', cases: [decidable(false, 'forbidden'), decidable(false, 'unauthenticated')], dependencies: [{ system: 'db:orders', failureTested: true }] },
      ]),
      [run('Create a shipment', true), run('Open a session', false)],
    );

    expect(summary.missingCases).toEqual([
      { action: 'Close', names: ['forbidden', 'unauthenticated'] },
      { action: 'Open', names: ['notFound'] },
    ]);
    expect(summary.untestedDependencies).toEqual([{ action: 'Open', names: ['payment-api'] }]);
    expect(summary.unverifiedEffects).toEqual({ count: 1, places: ['Create a shipment'] });
  });

  it('names apart the cases a scenario writes that the run did not prove, with the entry they are written on, as the report does', () => {
    const played = model([
      {
        name: 'Place an order',
        cases: [
          decidable(false, 'notFound'),
          { ...decidable(false, 'unauthenticated'), written: true, proof: 'notPlayed', trigger: 'legacy' },
          { ...decidable(false, 'forbidden'), written: true, proof: 'notPlayed', trigger: 'legacy' },
        ],
        dependencies: [],
      },
    ]);
    const summary = summarizeRun({ ...played, synthesis: { ...played.synthesis, score: { ...played.synthesis.score, writtenCases: 5, notPlayedCases: 2 } } }, []);

    expect(summary.missingCases).toEqual([{ action: 'Place an order', names: ['notFound'] }]);
    expect(summary.unprovenCases).toEqual([{ action: 'Place an order', names: ['unauthenticated', 'forbidden'], trigger: 'legacy' }]);
    expect(formatRunSummary(summary, translate)).toContain('    Place an order   unauthenticated (401), forbidden (403), by “legacy”');
  });

  it('names the message cases a use case a message triggers never covered, as the score counts them', () => {
    const summary = summarizeRun(
      model([
        {
          name: 'Welcome a new customer',
          cases: [],
          eventCases: [
            { kind: 'nominal', expected: true, covered: true },
            { kind: 'inputDown', expected: true, covered: false },
            { kind: 'ignored', expected: false, covered: false },
          ],
          dependencies: [],
        } as never,
      ]),
      [],
    );

    expect(summary.missingCases).toEqual([{ action: 'Welcome a new customer', names: ['inputDown'] }]);
  });

  it('names the cases of a screen use case nobody wrote, without an HTTP code, and those written but not proven', () => {
    const screen = model([
      {
        name: 'Browse the catalog',
        cases: [],
        uiCases: [
          { kind: 'nominal', expected: true, covered: true, written: true },
          { kind: 'unauthenticated', expected: true, covered: false, written: false },
          { kind: 'outage', expected: true, covered: false, written: true, proof: 'failed' },
        ],
        dependencies: [],
      } as never,
    ]);
    const summary = summarizeRun({ ...screen, synthesis: { ...screen.synthesis, score: { ...screen.synthesis.score, writtenCases: 4, failedCases: 1 } } }, []);
    const text = formatRunSummary(summary, translate);

    expect(text).toMatch(/^ {4}Browse the catalog {3}1 missing: unauthenticated$/m);
    expect(text).toContain('    Browse the catalog   API down\n');
  });

  it('names apart the cases missing on each trigger of a use case, and counts the use case once', () => {
    const actions = [
      {
        name: 'Cancel an order',
        cases: [
          { ...decidable(false, 'notFound'), trigger: 'current' },
          { ...decidable(false, 'unauthenticated'), trigger: 'legacy' },
          { ...decidable(false, 'notFound'), trigger: 'legacy' },
        ],
        dependencies: [],
      },
    ];

    const text = formatRunSummary(summarizeRun(model(actions), []), translate);

    expect(text).toContain(
      [
        '  3 cases missing in 1 use case:',
        '    Cancel an order   2 missing: unauthenticated (401), resource not found (404), by “legacy”',
        '    Cancel an order   1 missing: resource not found (404), by “current”',
      ].join('\n'),
    );
  });

  it('cuts the list after five use cases, never between two triggers of one', () => {
    const triggered = { name: 'A', cases: [{ ...decidable(false), trigger: 'current' }, { ...decidable(false), trigger: 'legacy' }], dependencies: [] };
    const others = ['B', 'C', 'D', 'E', 'F', 'G'].map((name) => ({ name, cases: [decidable(false)], dependencies: [] }));

    const text = formatRunSummary(summarizeRun(model([triggered, ...others]), []), translate);

    expect(text).toContain('8 cases missing in 7 use cases:');
    expect(text).toContain('    E   1 missing: forbidden (403)\n    … and 2 more use cases, in the report');
    expect(text.match(/^ {4}A /gm)).toHaveLength(2);
  });

  it('leaves out of the missing cases a raw request, which the score does not count', () => {
    const actions = [{ name: 'GET /orders', constant: null, cases: [decidable(false)], dependencies: [] }];

    expect(summarizeRun(model(actions), []).missingCases).toEqual([]);
  });

  it('names among the dependencies never put down only the partners, as the report asks', () => {
    const summary = summarizeRun(
      model([
        {
          name: 'Hand over',
          cases: [decidable(true)],
          dependencies: [
            { system: 'db:shipping', family: 'database', failureTested: false },
            { system: 'bus:shipping', family: 'event', failureTested: false },
            { system: 'carrier:labels', family: 'partner', failureTested: false },
            { system: 'customers:addresses', family: 'partner', failureTested: false, failurePosed: 'unverified' },
          ],
        },
      ]),
      [],
    );

    expect(summary.untestedDependencies).toEqual([{ action: 'Hand over', names: ['carrier:labels'] }]);
  });

  it('says the cases proven over the actions and the messages, and why fewer than written', () => {
    const scored = (score: Record<string, number>) =>
      ({ synthesis: { score: { coveredCases: 5, totalCases: 10, percent: 50, actions: 3, complete: 0, ...score } }, actions: [], scopeFindings: [], systems: [], corpus: { inheritedScenarios: 0 }, incompleteness: { scenarios: [] } }) as unknown as SummarisedModel;
    const onRabbit = [{ ...run('A', false), stack: 'postgres,rabbit' } as ScenarioRun];

    const proven = formatRunSummary(summarizeRun(scored({ events: 2, writtenCases: 8, notPlayedCases: 2, failedCases: 1 }), onRabbit), translate);
    expect(proven).toContain('Cases proven: 5 of 10 expected (50%), over 3 use cases and 2 messages.');
    expect(proven).toContain('Written: 8. 2 were not played on postgres + rabbit, 1 is covered only by a scenario that failed.');

    const throughAWay = formatRunSummary(summarizeRun(scored({ events: 2, writtenCases: 8, notPlayedCases: 3, notPlayedThroughWayCases: 2 }), onRabbit), translate);
    expect(throughAWay).toContain('Written: 8. 1 was not played on postgres + rabbit, 2 were written through a way this run did not play.');

    const asWritten = formatRunSummary(summarizeRun(scored({ events: 0, writtenCases: 5 }), []), translate);
    expect(asWritten).toContain('over 3 use cases.');
    expect(asWritten).not.toContain('Written:');
  });

  it('says how many ways of doing declared by .via no run played, and why, for a run semantic-cucumber run did not play', () => {
    const withWays = {
      ...model([]),
      ways: [
        {
          step: 'the customer opens the cart',
          ways: [
            { way: 'by its address', isDefault: true, runs: [{ scenario: 'A', scenarioKey: 'a', key: 'a', status: 'passed' }] },
            { way: 'by the menu', isDefault: false, runs: [] },
          ],
        },
      ],
    } as unknown as SummarisedModel;
    const line = '1 way of doing declared by .via was never played, as only semantic-cucumber run plays the ways.';

    expect(formatRunSummary(summarizeRun(withWays, [{ ...run('A', false), playedOutsideRun: true }]), translate)).toContain(line);
    expect(formatRunSummary(summarizeRun(withWays, [run('A', false)]), translate)).not.toContain(line);
    expect(formatRunSummary(summarizeRun(model([]), [{ ...run('A', false), playedOutsideRun: true }]), translate)).not.toContain('was never played');
  });

  // A failed scenario skipped the phrase that would have checked its effect.
  it('does not count the effect of a scenario that did not pass as one no phrase checks', () => {
    const summary = summarizeRun(model([]), [run('Cancel an order', true, 'failed'), run('Refund an order', true, 'undefined')]);

    expect(summary.unverifiedEffects).toEqual({ count: 0, places: [] });
  });

  it('names each missing case with its code, a 403 called forbidden in French too', () => {
    const actions = [{ name: 'Cancel an order', cases: [decidable(false, 'unauthenticated'), decidable(false, 'forbidden')], dependencies: [] }];

    const text = formatRunSummary(summarizeRun(model(actions), []), createTranslator(CATALOGS.fr, 'fr'));

    expect(text).toContain('non authentifié (401), interdit (403)');
  });

  // 064: one section per question, each action on its own line with what it lacks, by name.
  it('reads in sections: the coverage with each action’s missing cases, then the dependencies never put down', () => {
    const actions = [
      { name: 'Cancel an order', cases: [decidable(false, 'forbidden'), decidable(false, 'notFound')], dependencies: [{ system: 'payment-api', failureTested: false }] },
      { name: 'Refund an order', cases: [decidable(false, 'unauthenticated')], dependencies: [] },
    ];

    const text = formatRunSummary(summarizeRun(model(actions), []), translate);

    expect(text).toBe(
      [
        'Coverage',
        '  Cases proven: 3 of 10 expected (30%), over 2 use cases.',
        '  3 cases missing in 2 use cases:',
        '    Cancel an order   2 missing: forbidden (403), resource not found (404)',
        '    Refund an order   1 missing: unauthenticated (401)',
        '',
        'Never tested with a dependency down',
        '  Cancel an order   payment-api',
      ].join('\n'),
    );
  });

  it('says whether each dependency never put down is read, written or both', () => {
    const actions = [
      {
        name: 'Place an order',
        cases: [decidable(true)],
        dependencies: [
          { system: 'catalog:products', failureTested: false, role: 'read' as const },
          { system: 'inventory:reservations', failureTested: false, role: 'read-written' as const },
          { system: 'legacy-api', failureTested: false },
        ],
      },
    ];

    const text = formatRunSummary(summarizeRun(model(actions), []), translate);

    expect(text).toContain('  Place an order   catalog:products (read), inventory:reservations (read and written), legacy-api');
  });

  it('names the first five actions only, and says how many more the report holds', () => {
    const actions = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => ({ name, cases: [decidable(false)], dependencies: [] }));

    const text = formatRunSummary(summarizeRun(model(actions), []), translate);

    expect(text).toContain('    E   1 missing: forbidden (403)\n    … and 2 more use cases, in the report');
    expect(text).not.toContain('    F ');
  });

  it('leaves out a gap nobody has, and the section it would open', () => {
    const text = formatRunSummary(summarizeRun(model([{ name: 'Open', cases: [decidable(true)], dependencies: [] }]), []), translate);

    expect(text).toBe('Coverage\n  Cases proven: 3 of 10 expected (30%), over 1 use case.');
  });

  // A leak and an unjudged success are named at the end of the run.
  it('names the possible leaks, and each unjudged success with its resource and why', () => {
    const findings: ScopeFinding[] = [
      { scenario: 'Approve another order', feature: 'f', reading: 'possibleLeak', resource: 'hash-2' },
      { scenario: 'Close a session', feature: 'f', reading: 'unjudgedSuccess', resource: 's-9', cause: 'resourceWithoutScope' },
    ];

    const text = formatRunSummary(summarizeRun(model([], findings), []), translate);

    expect(text).toContain('1 scenario acted out of its scope and succeeded — a possible leak: Approve another order');
    expect(text).toContain('1 success was not checked against a scope: Close a session ("s-9": no ResourceInScope declares it)');
  });

  // The home of the report puts it first: the end of the run says it too, from the same reading.
  it('names the use cases a signed-out actor played though they ask for a signed-in one', () => {
    const actions = [
      { name: 'Browse the orders', cases: [], dependencies: [], accessSignal: 'openWithoutToken' },
      { name: 'Add to the cart', cases: [], dependencies: [] },
    ];

    const text = formatRunSummary(summarizeRun(model(actions), []), translate);

    expect(text).toContain('1 use case asking for a signed-in user was played by an actor presenting no credentials, and succeeded: Browse the orders');
  });

  // What the test process printed before Cucumber's failures is said here, in a line each.
  describe('what the test process printed before the failures', () => {
    // A rule, never a count — what a scenario not migrated moved depends on when an asynchronous effect lands.
    it('says, under the unverified effects, what their count covers and the rule that set a scenario apart', () => {
      const formerStep = { ...run('Bill a shipment', false), line: 9, effectsNotJudged: 'formerStep' } as ScenarioRun;
      const text = formatRunSummary(summarizeRun(model([], [], [], 156), [run('Create a shipment', true), formerStep]), translate);

      expect(text).toContain(
        [
          '  1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): Create a shipment',
          '     This count covers the only scenario judged, out of 2. A scenario with a step, from the When on, that is plain or plays a .forLegacyScenarios body is not judged on its effects.',
        ].join('\n'),
      );
    });

    // The Incomplete view reads these writes on the Then that read them as they stand: the end of the run counts the same.
    it('says, under the unverified effects, how many scenarios a state phrase reads them in, to turn into an effect phrase', () => {
      const readAsState = { key: 'shipping/create.feature:3', problems: [{ kind: 'unassertedEffect', line: 5, text: 'the shipment is kept', detail: 'db:shipping.shipments', verb: 'createdIn' }] };
      const atTheWhen = { key: 'shipping/bill.feature:3', problems: [{ kind: 'unassertedEffect', line: 4, detail: 'db:shipping.bills' }] };
      const incompleteness = { scenarios: [readAsState, atTheWhen] };
      const text = formatRunSummary(summarizeRun({ ...model([]), incompleteness } as unknown as SummarisedModel, [run('Create a shipment', true), run('Bill a shipment', true)]), translate);

      expect(text).toContain(
        [
          '  2 scenarios left an effect that no effect phrase checks (for example .createdIn or .updatedIn): Create a shipment, Bill a shipment',
          '     of which 1 where a state phrase reads this effect, to turn into an effect phrase',
        ].join('\n'),
      );
    });

    it('still says on how many scenarios its finding bears when none left an unverified effect', () => {
      const received = { ...run('A confirmed order is shipped', false), line: 9, effectsNotJudged: 'eventReceived' } as ScenarioRun;
      const text = formatRunSummary(summarizeRun(model([], [], [], 2), [run('Create a shipment', false), received]), translate);

      expect(text).toContain(
        '  The only scenario judged, out of 2, left no unverified effect on a declared system. A call to an undeclared route is not counted here, and the Box of the scenario shows it apart. Scenarios triggered by a message are not judged on their effects.',
      );
    });

    it('says nothing of the scope of its finding when every scenario was judged', () => {
      expect(formatRunSummary(summarizeRun(model([], [], [], 2), [run('Create a shipment', false)]), translate)).not.toContain('judged');
    });

    it('names the scenarios with several Whens, which no case and no dependency counts, and sends to check', () => {
      const scenarios = [1, 2, 3, 4].map((line) => ({ key: `ship:${line}`, feature: 'features/shipping/ship.feature' }));
      const incompleteness = {
        scenarios: [
          ...scenarios.map(({ key }, rank) => ({ key, problems: [{ kind: 'severalActs', line: 10 * (rank + 1), text: 'the customer ships the parcel again' }] })),
          { key: 'ship:9', problems: [{ kind: 'classicThen', line: 90 }] },
        ],
      };
      const text = formatRunSummary(summarizeRun({ ...model([]), scenarios, incompleteness } as unknown as SummarisedModel, []), translate);

      expect(text).toContain(
        [
          '  4 scenarios have several Whens, outside the cases and the dependencies: features/shipping/ship.feature:10, features/shipping/ship.feature:20, features/shipping/ship.feature:30, …',
          '     → semantic-cucumber check shows the When too many in each of them, and how to keep only one.',
        ].join('\n'),
      );
    });

    it('says nothing of the several Whens of a suite where each scenario has one', () => {
      const text = formatRunSummary(summarizeRun({ ...model([]), scenarios: [], incompleteness: { scenarios: [] } } as unknown as SummarisedModel, []), translate);

      expect(text).not.toContain('several Whens');
    });

    it('says nothing of a rule a suite without plain Cucumber steps has no use for', () => {
      const text = formatRunSummary(summarizeRun(model([]), [run('Create a shipment', true)]), translate);

      expect(text).not.toContain('not migrated yet where');
    });

    it('names the scenarios whose stub the service never called, one that failed after its When too', () => {
      const runs = [run('Return 429', false, 'passed', ['carrier:tracking-api:findParcel']), run('Broken', false, 'failed', ['customers:me']), run('Fine', false)];

      const text = formatRunSummary(summarizeRun(model([]), runs), translate);

      expect(text).toContain('  2 scenarios set up a stub the service never called, from its setup to the end of the scenario: Return 429, Broken');
    });

    // The summary names scenarios only, and nothing sent to the command that names what each one left.
    it('sends to check for the system or the stub of each scenario it named, and only when it named one', () => {
      const pointer = '→ semantic-cucumber check details these findings, with the system, the stub or the operation concerned.';

      expect(formatRunSummary(summarizeRun(model([]), [run('Return 429', false, 'passed', ['carrier:tracking-api:findParcel'])]), translate)).toContain(pointer);
      expect(formatRunSummary(summarizeRun(model([]), [run('Fine', false)]), translate)).not.toContain(pointer);
    });

    it('sends to check of the folder the run was written in, or to nothing when check cannot read it', () => {
      const findings = summarizeRun(model([]), [run('Return 429', false, 'passed', ['carrier:tracking-api:findParcel'])]);

      expect(formatRunSummary(findings, translate, { kind: 'check', reports: 'reports/mutation' })).toContain(
        '→ semantic-cucumber check --reports reports/mutation details these findings, with the system, the stub or the operation concerned.',
      );
      expect(formatRunSummary(findings, translate, { kind: 'none' })).not.toContain('semantic-cucumber check');
    });

    it('sends to check for an unverified effect and for an outage never met too', () => {
      const pointer = '→ semantic-cucumber check details these findings, with the system, the stub or the operation concerned.';
      const missed = { ...run('List while inventory is down', false), outages: [{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }] } as ScenarioRun;

      expect(formatRunSummary(summarizeRun(model([]), [run('Create a shipment', true)]), translate)).toContain(pointer);
      expect(formatRunSummary(summarizeRun(model([]), [missed]), translate)).toContain(pointer);
    });

    it('names apart the scenarios that put down a dependency their When never met (d27)', () => {
      const missed = { ...run('List while inventory is down', false), outages: [{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }] } as ScenarioRun;

      const text = formatRunSummary(summarizeRun(model([]), [missed, run('Fine', false)]), translate);

      expect(text).toContain('  1 scenario put down a dependency its When never met: List while inventory is down');
      expect(text).not.toContain('never called');
    });

    it('names the declared systems no phrase measures, as check does', () => {
      const systems = [{ name: 'stockCache', observed: false }, { name: 'db:shipping', observed: true }];

      const text = formatRunSummary(summarizeRun(model([], [], systems), []), translate);

      expect(text).toContain('  1 declared system no phrase measures: stockCache');
    });

    it('names the domains of semantics/ that features/ has not: the run goes on, the end says so', () => {
      const withOrphans = { ...model([]), featureDomains: { flat: false, orphans: [{ domain: 'housekeeping', directory: 'semantics/domains/housekeeping' }] } } as unknown as SummarisedModel;

      const text = formatRunSummary(summarizeRun(withOrphans, []), translate);

      expect(text).toContain('  1 domain of semantics/ has no folder in features/, its use cases shown with the transverse ones: semantics/domains/housekeeping');
    });

    it('counts the regex groups a parameter type converts, and names each step once', () => {
      const coincidences = [coincidence('steps/kafka.steps.ts', 9, 1), coincidence('steps/kafka.steps.ts', 9, 2), coincidence('steps/order.steps.ts', 90, 2)];

      const text = formatRunSummary(summarizeRun(model([]), [], coincidences), translate);

      expect(text).toContain('  3 regex groups converted by a parameter type: steps/kafka.steps.ts:9, steps/order.steps.ts:90');
    });
  });

  it('names the roles, reasons, scopes and ways the report could not read, with their file and line', () => {
    const unread = [
      { file: 'steps/roles.steps.ts', line: 4, expression: "rolesOf('merchandiser')", cause: 'call' as const },
      { file: 'steps/roles.steps.ts', line: 9, expression: 'role', cause: 'unfollowed' as const },
    ];

    const text = formatRunSummary(summarizeRun(model([]), [], [], unread), translate);

    expect(text).toContain("steps/roles.steps.ts:4 rolesOf('merchandiser')");
    expect(text).toContain('steps/roles.steps.ts:9 role');
  });
});

describe('the calls the end of the run says reached the mock server without their mount point', () => {
  it('names each, with the backend that expected it and its mount point, and how to fix the address', () => {
    const unprefixed = { method: 'POST', path: '/oauth/token', count: 2, expectedAt: [{ backend: 'catalog', address: '/catalog' }] };
    const runs = [
      { feature: 'features/shipping/ship.feature', line: 3, scenario: 'Pay', status: 'failed', undeclaredCalls: [unprefixed, { method: 'GET', path: '/health', count: 1 }] },
      { feature: 'features/shipping/ship.feature', line: 3, scenario: 'Refund', status: 'failed', undeclaredCalls: [unprefixed] },
    ] as unknown as ScenarioRun[];

    const lines = formatRunSummary(summarizeRun(model([]), runs), createTranslator(CATALOGS.en, 'en')).split('\n');

    expect(lines).toContain(
      "  1 call reached the mock server without the mount point of its backend: POST /oauth/token → catalog (/catalog). Check the variable that gives the application this address, or a client that builds its URL with new URL('/…', base), which drops the path.",
    );
  });

  it('names one a front observed without verifying it too', () => {
    const unprefixed = { method: 'GET', path: '/flags', count: 1, expectedAt: [{ backend: 'flags', address: '/flags-api' }] };
    const runs = [{ feature: 'features/shipping/ship.feature', line: 3, scenario: 'Approve', status: 'passed', unverifiedCalls: { authentication: [], duringLoading: [unprefixed], afterOpening: [] } }] as unknown as ScenarioRun[];

    const lines = formatRunSummary(summarizeRun(model([]), runs), createTranslator(CATALOGS.en, 'en')).split('\n');

    expect(lines.some((line) => line.includes('GET /flags → flags (/flags-api)'))).toBe(true);
  });
});

describe("the end of a run that recorded none of its tests' calls to the application", () => {
  const unrecorded = [{ feature: 'features/shipping/ship.feature', line: 3, scenario: 'List the orders', status: 'passed', sutCallsUnrecorded: true }] as unknown as ScenarioRun[];
  const withRoutes = { ...model([]), project: 'orders', http: { routes: [{ method: 'GET', path: '/orders' }] } } as unknown as SummarisedModel;

  it('says first that they are not recorded, what is lost, and on which map', () => {
    const text = formatRunSummary(summarizeRun(withRoutes, unrecorded, [], [], 'demo-shop'), translate);

    expect(text.split('\n\n')[0]).toBe(
      "Your tests' calls to orders are not recorded, so the report does not show which API routes your tests play. On the map of the demo-shop application, the routes other services call on orders show as unmeasured. Set the baseUrl field of back() in the init.ts of orders: back({ baseUrl }).",
    );
  });

  it('names no map for a project that declares no application', () => {
    expect(formatRunSummary(summarizeRun(withRoutes, unrecorded), translate)).not.toContain('map');
  });

  it('says nothing for a service without routes, tested through its messages only', () => {
    const eventsOnly = { ...model([]), project: 'notifications', http: { routes: [] } } as unknown as SummarisedModel;

    expect(summarizeRun(eventsOnly, unrecorded)).not.toHaveProperty('unrecordedApplicationCalls');
    expect(summarizeRun(withRoutes, [{ feature: 'features/shipping/ship.feature', line: 3, scenario: 'one', status: 'passed' }] as unknown as ScenarioRun[])).not.toHaveProperty('unrecordedApplicationCalls');
  });
});

describe('the end of a run of a front whose capture left something aside', () => {
  const coverage = (told: object) => ({ ...model([]), actionCoverage: { pages: [], scopesNotFound: [], inShadow: [], ...told } }) as unknown as SummarisedModel;
  const sectionOf = (told: object) => formatRunSummary(summarizeRun(coverage(told), []), translate).split('\n\n')[0];

  it('says first the scope that finds no element, of which page, and what follows from it', () => {
    expect(sectionOf({ scopesNotFound: [{ route: '/cart', roots: ['.cart-board'] }] })).toBe(
      'The scope .cart-board of the page /cart was found on no screen recorded during the tests. Either the selector is wrong, and the actions of that part of the screen do not count for the page, or the tests never showed that element. Check scope in its declaration.',
    );
  });

  it('says so of a root of the layout', () => {
    expect(sectionOf({ scopesNotFound: [{ route: '*', roots: ['footer', 'aside'] }] })).toBe(
      'The scope footer, aside of the layout was found on no screen recorded during the tests. Either the selector is wrong, and the actions of that part of the screen do not count for the layout, or the tests never showed that element. Check scope in its declaration.',
    );
  });

  it('says on how many pages actions stand in web components, and the most one screen showed, which the report does not count', () => {
    expect(sectionOf({ inShadow: [{ route: '/cart', count: 2 }, { route: '/orders', count: 40 }] })).toBe(
      'Web components (shadow DOM) show actions on 2 pages, up to 40 on one screen. These actions were not recorded, and the figures of the actions in the report do not count them.',
    );
  });

  it('says nothing of a capture that left nothing aside', () => {
    expect(summarizeRun(coverage({}), [])).not.toHaveProperty('captureLeftAside');
  });
});
