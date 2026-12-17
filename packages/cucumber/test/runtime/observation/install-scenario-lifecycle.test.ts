import { describe, expect, it } from 'vitest';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { installObservation, type ObservationDependencies, type ScenarioHookParameter, type StepHookParameter } from '../../../src/runtime/observation/install';
import type { ScenarioObservation } from '../../../src/runtime/observation/observation';

interface Findings {
  readonly silent: unknown[];
  readonly holes: unknown[];
  readonly received: unknown[];
  readonly observed: unknown[];
  readonly unchanged: string[];
  readonly seeded: unknown[];
  readonly consumed: unknown[];
  readonly uncalled: string[];
  readonly outages: unknown[];
  readonly actBefore: string[] | undefined;
  readonly undeclaredTables: unknown[];
  readonly undeclaredCalls: unknown[];
  readonly declaredCalls: unknown[] | undefined;
  readonly staticCalls: unknown[];
}

const NOTHING: Findings = {
  silent: [],
  holes: [],
  received: [],
  observed: [],
  unchanged: [],
  seeded: [],
  consumed: [],
  uncalled: [],
  outages: [],
  actBefore: undefined,
  undeclaredTables: [],
  undeclaredCalls: [],
  declaredCalls: undefined,
  staticCalls: [],
};

const EVERYTHING: Findings = {
  silent: [{ system: 'mail:outbox' }],
  holes: [{ system: 'db:orders' }],
  received: [{ topic: 'orders' }],
  observed: [{ system: 'db:orders' }],
  unchanged: ['db:stock'],
  seeded: [{ system: 'db:customers' }],
  consumed: [{ system: 'query:customers' }],
  uncalled: ['query:customers.find'],
  outages: [{ system: 'payments', met: ['charge'] }],
  actBefore: ['query:catalog.find'],
  undeclaredTables: [{ table: 'audit' }],
  undeclaredCalls: [{ route: 'GET /x' }],
  declaredCalls: [{ operation: 'charge' }],
  staticCalls: [{ route: 'GET /static' }],
};

type StepType = 'Context' | 'Action' | 'Outcome' | 'Unknown';

/** An observed run whose observation answers `findings`, every call of the library logged in order. */
function observedRun(findings: Findings) {
  const log: string[] = [];
  const reports: Record<string, unknown[]> = {};
  const phases: string[] = [];
  const read = <T>(name: string, value: T) => () => (log.push(name), value);
  const logged = (name: string) => async () => void log.push(name);
  const observation = {
    idle: false,
    reset: () => void log.push('reset'),
    watch: () => undefined,
    watchForHoles: () => undefined,
    openedPage: { checkTheScreenOf: () => undefined },
    baselineSeed: logged('baselineSeed'),
    captureSeeded: logged('captureSeeded'),
    baselineSentinels: async () => undefined,
    baselineConsumed: async () => [],
    markActStep: async () => undefined,
    enterActionGroup: logged('enterActionGroup'),
    snapshotOpenGroup: async () => undefined,
    snapshotSentinels: async () => undefined,
    snapshotConsumed: async () => undefined,
    snapshotReaction: logged('snapshotReaction'),
    rereadUncalled: logged('rereadUncalled'),
    receivedEvents: read('receivedEvents', findings.received),
    unconsulted: read('unconsulted', findings.silent),
    holes: async () => (log.push('holes'), findings.holes),
    observed: read('observed', findings.observed),
    measuredUnchanged: read('measuredUnchanged', findings.unchanged),
    seededInputs: read('seededInputs', findings.seeded),
    consumedInputs: read('consumedInputs', findings.consumed),
    uncalledStubs: read('uncalledStubs', findings.uncalled),
    outagesMet: read('outagesMet', findings.outages),
    stubsOfTheActBefore: read('stubsOfTheActBefore', findings.actBefore),
  } as unknown as ScenarioObservation;
  const reportTo = (name: string) => (value: unknown) => {
    log.push(name);
    reports[name] = [...(reports[name] ?? []), value];
  };
  let before: ((parameter: ScenarioHookParameter) => void | Promise<void>) | undefined;
  let beforeStep: ((parameter: StepHookParameter) => Promise<void>) | undefined;
  let afterStep: ((parameter: StepHookParameter) => Promise<void>) | undefined;
  let after: ((parameter: ScenarioHookParameter) => Promise<void>) | undefined;
  const dependencies: ObservationDependencies = {
    effects: new EffectRegistry(),
    observation,
    before: (handler) => (before = handler),
    beforeStep: (handler) => (beforeStep = handler),
    afterStep: (handler) => (afterStep = handler),
    after: (handler) => (after = handler),
    matches: () => false,
    report: reportTo('report'),
    reportObserved: reportTo('reportObserved'),
    reportUnchanged: reportTo('reportUnchanged'),
    reportUncalled: reportTo('reportUncalled'),
    reportOutages: reportTo('reportOutages'),
    reportActBefore: reportTo('reportActBefore'),
    reportSeeded: reportTo('reportSeeded'),
    reportConsumed: reportTo('reportConsumed'),
    reportReceived: reportTo('reportReceived'),
    reportOtherReactions: reportTo('reportOtherReactions'),
    undeclaredTables: { baseline: async () => undefined, snapshot: async () => undefined, moved: () => findings.undeclaredTables },
    reportUndeclaredTables: reportTo('reportUndeclaredTables'),
    undeclaredCalls: {
      baseline: async () => undefined,
      snapshot: async () => undefined,
      moved: () => findings.undeclaredCalls,
      declaredCalls: () => findings.declaredCalls,
      actCalls: () => [],
    },
    reportUndeclaredCalls: reportTo('reportUndeclaredCalls'),
    reportOutboundCalls: reportTo('reportOutboundCalls'),
    staticMappings: { mark: logged('markStaticMappings'), served: () => findings.staticCalls },
    reportStaticCalls: reportTo('reportStaticCalls'),
    observeSteps: {
      beginScenario: logged('beginObservedSteps'),
      endStep: async (step) => void phases.push(step.phase),
      finish: () => ({ steps: [] }) as never,
    },
    endScenario: () => void log.push('endScenario'),
  } as ObservationDependencies;
  installObservation(dependencies);

  return {
    log,
    reports,
    phases,
    /** Plays a scenario of these steps to its end; the log then holds its closing alone when `closingOnly`. */
    play: async (types: readonly StepType[], closingOnly = false, { failingAt, stepsUnknown = false }: { failingAt?: number; stepsUnknown?: boolean } = {}) => {
      const steps = types.map((type) => ({ text: 'a step', type }));
      const scenario = { pickle: { name: 'A scenario', ...(stepsUnknown ? {} : { steps }) } };
      await before?.(scenario);
      for (const [index, type] of types.entries()) {
        await beforeStep?.({ pickleStep: { type } });
        await afterStep?.({ pickleStep: { type }, result: { status: index === failingAt ? 'FAILED' : 'PASSED' } });
        if (index === failingAt) break;
      }
      if (closingOnly) log.length = 0;
      await after?.(scenario);
    },
  };
}

async function closedScenario(findings: Findings) {
  const run = observedRun(findings);
  await run.play(['Action'], true);
  return run;
}

describe('the end of an observed scenario', () => {
  it('reports nothing when the scenario found nothing', async () => {
    const { reports } = await closedScenario(NOTHING);

    expect(reports).toEqual({});
  });

  it('reports each finding once, to its own report', async () => {
    const { reports } = await closedScenario({ ...EVERYTHING, received: [] });

    expect(reports).toEqual({
      report: [[...EVERYTHING.silent, ...EVERYTHING.holes]],
      reportUndeclaredTables: [EVERYTHING.undeclaredTables],
      reportUndeclaredCalls: [EVERYTHING.undeclaredCalls],
      reportOutboundCalls: [EVERYTHING.declaredCalls],
      reportStaticCalls: [EVERYTHING.staticCalls],
      reportObserved: [EVERYTHING.observed],
      reportUnchanged: [EVERYTHING.unchanged],
      reportSeeded: [EVERYTHING.seeded],
      reportConsumed: [EVERYTHING.consumed],
      reportUncalled: [EVERYTHING.uncalled],
      reportOutages: [EVERYTHING.outages],
      reportActBefore: [EVERYTHING.actBefore],
    });
  });

  it('blames what no phrase checked on another reaction when an event triggered the scenario, and reports the event', async () => {
    const { reports } = await closedScenario(EVERYTHING);

    expect(reports['report']).toBeUndefined();
    expect(reports['reportOtherReactions']).toEqual([[...EVERYTHING.silent, ...EVERYTHING.holes]]);
    expect(reports['reportReceived']).toEqual([EVERYTHING.received]);
  });

  it('reads the uncalled stubs once the grace delay re-read them, and the stubs of the act before after the reaction is read again', async () => {
    const { log } = await closedScenario(EVERYTHING);
    const at = (name: string) => log.indexOf(name);

    expect(at('rereadUncalled')).toBeLessThan(at('uncalledStubs'));
    expect(at('uncalledStubs')).toBeLessThan(at('reportUncalled'));
    expect(at('rereadUncalled')).toBeLessThan(at('snapshotReaction'));
    expect(at('snapshotReaction')).toBeLessThan(at('stubsOfTheActBefore'));
  });

  it('re-reads the stubs still uncalled at the last step, before an After of the project can empty the journal', async () => {
    const run = observedRun(EVERYTHING);
    await run.play(['Context', 'Action', 'Outcome']);
    const at = (name: string) => run.log.indexOf(name);

    expect(at('rereadUncalled')).toBeGreaterThanOrEqual(0);
    expect(at('rereadUncalled')).toBeLessThan(at('receivedEvents'));
  });

  it('re-reads the stubs still uncalled at the step that stops the scenario, before the After', async () => {
    const run = observedRun(EVERYTHING);
    await run.play(['Context', 'Action', 'Outcome', 'Outcome'], false, { failingAt: 2 });
    const at = (name: string) => run.log.indexOf(name);

    expect(at('rereadUncalled')).toBeGreaterThanOrEqual(0);
    expect(at('rereadUncalled')).toBeLessThan(at('receivedEvents'));
  });

  it('leaves the re-read to the After when the step count is unknown', async () => {
    const run = observedRun(EVERYTHING);
    await run.play(['Context', 'Action', 'Outcome'], false, { stepsUnknown: true });
    const at = (name: string) => run.log.indexOf(name);

    expect(at('rereadUncalled')).toBeGreaterThan(at('receivedEvents'));
  });

  it('re-reads the uncalled stubs before reading the consumed inputs, when the step count is unknown', async () => {
    const run = observedRun(EVERYTHING);
    await run.play(['Context', 'Action', 'Outcome'], false, { stepsUnknown: true });
    const at = (name: string) => run.log.indexOf(name);

    expect(at('rereadUncalled')).toBeLessThan(at('consumedInputs'));
  });

  it('ends the scenario last, its observation reset first', async () => {
    const { log } = await closedScenario(EVERYTHING);

    expect(log.slice(-2)).toEqual(['reset', 'endScenario']);
  });
});

describe('each observed scenario', () => {
  const countIn = (log: readonly string[], name: string) => log.filter((entry) => entry === name).length;

  it('takes its own act baseline at its first When', async () => {
    const run = observedRun(NOTHING);
    await run.play(['Action']);
    await run.play(['Action']);

    expect(countIn(run.log, 'captureSeeded')).toBe(2);
  });

  it('takes its own seed baseline before its first Given', async () => {
    const run = observedRun(NOTHING);
    await run.play(['Context', 'Action']);
    await run.play(['Context', 'Action']);

    expect(countIn(run.log, 'baselineSeed')).toBe(2);
  });

  it('opens its own window at its first step, the mappings marked there', async () => {
    const run = observedRun(NOTHING);
    await run.play(['Context', 'Action']);
    await run.play(['Context', 'Action']);

    expect([countIn(run.log, 'beginObservedSteps'), countIn(run.log, 'markStaticMappings')]).toEqual([2, 2]);
  });

  it('starts a new arc of acts, even when the scenario before ended on a When', async () => {
    const run = observedRun(NOTHING);
    await run.play(['Action']);
    await run.play(['Action']);

    expect(countIn(run.log, 'enterActionGroup')).toBe(2);
  });

  it('gives a first step written with * the phase of a Given, whatever phase the scenario before ended in', async () => {
    const run = observedRun(NOTHING);
    await run.play(['Action', 'Outcome']);
    await run.play(['Unknown']);

    expect(run.phases.at(-1)).toBe('given');
  });

  it('reports no table nor call no view declares when it has no When: its Given writes are its setting', async () => {
    const run = observedRun(EVERYTHING);
    await run.play(['Context', 'Outcome']);

    expect(Object.keys(run.reports).filter((name) => /Undeclared|Outbound|Static/.test(name))).toEqual([]);
  });
});
