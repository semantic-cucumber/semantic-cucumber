import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { ScenarioEverywhere } from './everywhere';
import type { ScenarioInReport } from './expectations';
import { editedText, reportMutations, ReportSuite, stackOf, type Player } from './report-suite';
import { RunStoppedBeforeScenarios } from './suite-run';

const feature = `Feature: Create an account

  Background:
    Given Alice is a customer

  Scenario: A visitor creates an account
    When a visitor signs up
    Then the visitor receives 201
    And an account is created
    And customers announces nothing
`;

interface ScenarioFixture {
  readonly name: string;
  readonly run?: Record<string, unknown>;
  readonly gherkin?: readonly unknown[];
}

function modelWith(scenarios: readonly ScenarioFixture[], extra: Record<string, unknown> = {}): ReportModel {
  return {
    project: 'p',
    scenarios: scenarios.map(({ name, gherkin = [] }) => ({ scenario: name, key: name, gherkin, inputs: [], effects: [], stateChanges: [] })),
    execution: null,
    actions: [{ name: 'Create an account', cases: [{ kind: 'unauthenticated', expected: true, applies: true, covered: false }], dependencies: [] }],
    apis: [],
    ...extra,
  } as unknown as ReportModel;
}

/** The model of a run: with the execution of each scenario. */
function played(scenarios: readonly ScenarioFixture[], extra: Record<string, unknown> = {}): ReportModel {
  const model = modelWith(scenarios, extra);
  const byScenario = Object.fromEntries(scenarios.map(({ name, run = {} }) => [name, { status: 'passed', ...run }]));
  return { ...model, execution: { byScenario } } as unknown as ReportModel;
}

let base: string;
let features: string;
let calls: { name: string; targets: readonly string[]; traced?: boolean; featureText: string }[];

beforeEach(() => {
  // The integration folder, as a service has it: a killed play may leave a file mutated anywhere in it.
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'report-suite-'));
  features = path.join(base, 'features');
  fs.mkdirSync(features);
  fs.writeFileSync(path.join(features, 'sign-up.feature'), feature);
  calls = [];
});

afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

function suiteWith(answer: (run: { name: string; targets: readonly string[]; traced?: boolean }) => ReportModel, analysis: ReportModel = modelWith([])): ReportSuite {
  const player: Player = (run) => {
    const featureText = run.targets.length > 0 ? fs.readFileSync(run.targets[0]!, 'utf8') : fs.readFileSync(path.join(features, 'sign-up.feature'), 'utf8');
    calls.push({ ...run, featureText });
    return answer(run);
  };
  return new ReportSuite(features, player, () => analysis);
}

const scenario = 'A visitor creates an account';
const hole = { silentEffects: [{ system: 'db:customers.customers' }] };

describe('a report suite', () => {
  it('refuses to be read before it is played', () => {
    const suite = suiteWith(() => played([]));

    expect(() => suite.report).toThrow(/was not played: call `beforeAll\(\(\) => suite.play\(\), …\)`/);
  });

  it('plays the suite as written once, and the mutants once, grouped beside their controls, then removes the copies', async () => {
    const suite = suiteWith(() => played([{ name: scenario }]));
    suite.mutate(scenario).without('And an account is created');
    suite.mutate(scenario).without('Then the visitor receives 201');

    await suite.play();

    expect(calls.map((call) => [call.name, call.targets.map((target) => path.basename(target))])).toEqual([
      ['as-written-1', []],
      ['grouped-1', ['__mutation-m1.feature', '__mutation-m2.feature']],
    ]);
    expect(calls[1]!.featureText).toContain('Scenario: A visitor creates an account [mutant m1]');
    expect(fs.readdirSync(features)).toEqual(['sign-up.feature']);
  });

  it('judges a mutant against its control', async () => {
    const suite = suiteWith((run) =>
      run.name.startsWith('grouped')
        ? played([{ name: `${scenario} [mutant m1]`, run: hole }, { name: `${scenario} [control m1]` }, { name: `${scenario} [mutant m2]`, run: hole }, { name: `${scenario} [control m2]`, run: hole }])
        : played([{ name: scenario }]),
    );
    const caught = suite.mutate(scenario).without('And an account is created');
    const unproven = suite.mutate(scenario).without('Then the visitor receives 201');

    await suite.play();

    expect(caught).toShowHole('db:customers.customers');
    expect(() => expect(unproven).toShowHole('db:customers.customers')).toThrow('"A visitor creates an account [control m2]" already shows an unasserted effect on db:customers.customers.');
  });

  it('plays the suite as many times as a subject asks, and requires what it expects on every run', async () => {
    let run = 0;
    const suite = suiteWith(() => {
      run += 1;
      return played([{ name: scenario, run: run === 2 ? {} : hole }]);
    });
    const flaky = suite.scenario(scenario).notFlaky(3);

    await suite.play();

    expect(calls.map((call) => call.name)).toEqual(['as-written-1', 'as-written-2', 'as-written-3']);
    expect(() => expect(flaky).toShowHole('db:customers.customers')).toThrow(
      `No unasserted effect on db:customers.customers in "${scenario}"; the report shows none. — in 1 run(s) out of 3 (run 2).`,
    );
  });

  it('plays a mutation alone in place, puts the feature back, and measures how far a figure moved', async () => {
    const suite = suiteWith((run) => played([{ name: run.name.startsWith('alone') ? `${scenario} [mutant m1]` : scenario }], { corpus: { scenarios: run.name.startsWith('alone') ? 19 : 20 } }));
    const mutant = suite.mutate(scenario).without('And an account is created').alone();

    await suite.play();

    expect(calls[1]!.featureText).not.toContain('And an account is created');
    expect(fs.readFileSync(path.join(features, 'sign-up.feature'), 'utf8')).toBe(feature);
    expect(mutant.change((shown) => shown.corpus.scenarios)).toBe(-1);
  });

  it('plays a mutation alone in a run narrowed to the target named, as the IDE plays one scenario by its line', async () => {
    const targets: (readonly string[])[] = [];
    const suite = new ReportSuite(features, (run) => {
      targets.push(run.targets);
      return played([{ name: run.name.startsWith('alone') ? `${scenario} [mutant m1]` : scenario }]);
    }, () => modelWith([]));
    suite.mutate(scenario).without('And an account is created').narrowedTo('features/sign-up.feature:6');

    await suite.play();

    expect(targets).toEqual([[], [path.join(base, 'features/sign-up.feature:6')]]);
    expect(fs.readFileSync(path.join(features, 'sign-up.feature'), 'utf8')).toBe(feature);
  });

  it('refuses a change measured on a mutation that was not played alone', () => {
    const suite = suiteWith(() => played([]));

    expect(() => suite.mutate(scenario).without('Then x').change(() => 0)).toThrow(/add \.alone\(\)/);
  });

  it('leaves out of a sweep a step whose system another step of the scenario also asserts', () => {
    const analysis = modelWith([
      {
        name: scenario,
        gherkin: [
          { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }] },
          { text: 'customers announces nothing', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }] },
        ],
      },
    ]);

    const { mutants, leftOut } = suiteWith(() => played([]), analysis).sweep.without.Then.Fact();

    expect(mutants).toEqual([]);
    expect(leftOut).toEqual([
      `${scenario}: an account is created ("customers announces nothing" asserts the same system)`,
      `${scenario}: customers announces nothing ("an account is created" asserts the same system)`,
    ]);
  });

  // A check of the whole table covers its slices; the reverse would leave a write outside the slice unasserted.
  it('leaves out of a sweep a step on a slice whose whole table another step asserts, and never that other step', () => {
    const analysis = modelWith([
      {
        name: scenario,
        gherkin: [
          { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }] },
          {
            text: 'customers announces nothing',
            role: 'outcome',
            operation: 'Fact',
            systems: [{ key: 'db:customers.unverified.created', table: 'db:customers.customers.created' }],
          },
        ],
      },
    ]);

    const { mutants, leftOut } = suiteWith(() => played([]), analysis).sweep.without.Then.Fact();

    expect(mutants.map((mutant) => mutant.removedStep)).toEqual(['an account is created']);
    expect(leftOut).toEqual([`${scenario}: customers announces nothing ("an account is created" asserts its whole table)`]);
  });

  it('leaves out of a sweep a fact that only mentions its systems: removed, it leaves nothing unasserted', () => {
    const analysis = modelWith([
      {
        name: scenario,
        gherkin: [
          { text: 'the account holds its address', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers', mentioned: true }] },
          { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }, { key: 'db:customers', mentioned: true }] },
        ],
      },
    ]);

    const { mutants, leftOut } = suiteWith(() => played([]), analysis).sweep.without.Then.Fact();

    expect(mutants.map((mutant) => mutant.removedStep)).toEqual(['an account is created']);
    expect(mutants[0]!.swept).toEqual({ systems: ['db:customers.customers.created'], triggeredByEvent: false });
    expect(leftOut).toEqual([]);
  });

  it('does not count as a sibling a step of another role that names the same system, a stub posed or an act', () => {
    const analysis = modelWith([
      {
        name: scenario,
        gherkin: [
          { text: 'a visitor signs up', role: 'action', operation: 'ActorPerforms', systems: [{ key: 'db:customers.customers.created' }] },
          { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }] },
        ],
      },
    ]);

    const { mutants, leftOut } = suiteWith(() => played([]), analysis).sweep.without.Then.Fact();

    expect(mutants.map((mutant) => mutant.removedStep)).toEqual(['an account is created']);
    expect(leftOut).toEqual([]);
  });

  it('sweeps the steps of a kind: an absence and a background step are not mutated, the latter said why', () => {
    const analysis = modelWith([
      {
        name: scenario,
        gherkin: [
          { text: 'Alice is a customer', role: 'context', operation: 'ActorIs' },
          { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created' }] },
          { text: 'customers announces nothing', role: 'outcome', operation: 'Fact', systems: [{ key: 'bus:customers', absent: true }] },
        ],
      },
    ]);
    const suite = suiteWith(() => played([]), analysis);

    const sideEffects = suite.sweep.without.Then.Fact();
    const actors = suite.sweep.without.Given.Actor();

    expect(sideEffects.mutants.map((mutant) => mutant.removedStep)).toEqual(['an account is created']);
    expect(sideEffects.mutants[0]!.swept).toEqual({ systems: ['db:customers.customers.created'], triggeredByEvent: false });
    expect(sideEffects.leftOut).toEqual([]);
    expect(actors.mutants).toEqual([]);
    expect(actors.leftOut).toEqual([`${scenario}: Alice is a customer (The scenario "${scenario}" has no step "Alice is a customer". Its steps:)`]);
  });

  it('reads the report of the suite as written with the report matchers', async () => {
    const suite = suiteWith(() => played([{ name: scenario }]));

    await suite.play();

    expect(suite.report).toListAction('Create an account');
    expect(suite.report).toHaveCase('Create an account', 'unauthenticated', 'missing');
    expect(() => expect(suite.report).toHaveCase('Create an account', 'unauthenticated', 'n/a')).toThrow('The case unauthenticated of "Create an account" is missing, not n/a.');
  });
});

describe('a scenario read on a traced run', () => {
  it('plays the suite once more with the service instrumented, and reads the traced scenario there only', async () => {
    const suite = suiteWith((run) => played([{ name: scenario, run: run.traced === true ? { durationMs: 2 } : { durationMs: 1 } }]));
    const traced = suite.scenario(scenario).traced();
    const asWritten = suite.scenario(scenario);

    await suite.play();

    expect(calls.map((call) => ({ name: call.name, traced: call.traced === true }))).toEqual([
      { name: 'as-written-1', traced: false },
      { name: 'traced-1', traced: true },
    ]);
    const durationOf = (handle: typeof traced) => handle.inRuns()[0]!.model.execution?.byScenario[scenario]?.durationMs;
    expect(durationOf(traced)).toBe(2);
    expect(durationOf(asWritten)).toBe(1);
  });

  it('plays no traced run when no scenario asks for one', async () => {
    const suite = suiteWith(() => played([{ name: scenario }]));
    suite.scenario(scenario);

    await suite.play();

    expect(calls.map((call) => call.name)).toEqual(['as-written-1']);
  });
});

describe('a suite whose scenarios as written must pass', () => {
  const failing = { status: 'failed', steps: [{ text: 'And an account is created', status: 'failed', message: 'Expected 1 row, got 0' }] };

  it('fails its play when a scenario does not pass as written, naming the scenario, its status, the run and the step that broke', async () => {
    const suite = suiteWith(() => played([{ name: scenario, run: failing }]));
    suite.scenario(scenario);

    await expect(suite.play()).rejects.toThrow(/"A visitor creates an account" did not pass \(failed\) in as-written-1: And an account is created — Expected 1 row, got 0/);
  });

  it('fails its play when a scenario does not pass on the traced run', async () => {
    const suite = suiteWith((run) => played([{ name: scenario, run: run.traced === true ? failing : {} }]));
    suite.scenario(scenario).traced();

    await expect(suite.play()).rejects.toThrow(/did not pass \(failed\) in traced-1/);
  });

  it('names the run of several that a scenario did not pass', async () => {
    const suite = suiteWith((run) => played([{ name: scenario, run: run.name === 'as-written-2' ? failing : {} }]));
    suite.scenario(scenario).notFlaky(3);

    await expect(suite.play()).rejects.toThrow(/in as-written-2/);
  });

  it('lets a mutant fail: only the suite as written must pass', async () => {
    const suite = suiteWith((run) => played([{ name: scenario, run: run.name.startsWith('as-written') ? {} : failing }]));
    suite.mutate(scenario).without('And an account is created').failing().alone();

    await expect(suite.play()).resolves.toBeUndefined();
  });
});

describe('the stack a suite is played on', () => {
  it('is the one the environment imposes when the suite chose none', () => {
    expect(stackOf({}, { REPORT_MUTATIONS_STACK: 'all' })).toBe('all');
    expect(stackOf({}, { REPORT_MUTATIONS_STACK: '' })).toBeUndefined();
    expect(stackOf({}, {})).toBeUndefined();
  });

  it('is none for a suite that declares no stacks, whatever the environment imposes', () => {
    expect(stackOf({}, { REPORT_MUTATIONS_STACK: 'all' }, false)).toBeUndefined();
  });

  it('stays the one a suite written for one stack chose, whatever the environment imposes', () => {
    expect(stackOf({ stack: 'postgres,rabbit' }, { REPORT_MUTATIONS_STACK: 'all' })).toBe('postgres,rabbit');
  });
});

describe('a suite read everywhere', () => {
  const printing = (asked: string[]) => (runName: string) => {
    asked.push(runName);
    return { runConsole: `printed by ${runName}`, check: '' };
  };

  it('reads what the run as written printed, once however often it is asked', async () => {
    const asked: string[] = [];
    const suite = new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([]), printing(asked));

    await suite.play();

    expect(suite.everywhere.printed.runConsole).toBe('printed by as-written-1');
    expect(suite.everywhere.report).toBe(suite.report);
    expect(asked).toEqual(['as-written-1']);
  });

  it('hands a scenario read everywhere what each of its runs printed, and the others nothing', async () => {
    const suite = new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([]), printing([]));
    const everywhere = suite.scenario(scenario).everywhere().notFlaky(2);
    const onThePage = suite.scenario(scenario);

    await suite.play();

    expect(everywhere.inRuns().map((subject) => ('printed' in subject ? (subject as ScenarioEverywhere).printed.runConsole : undefined))).toEqual(['printed by as-written-1', 'printed by as-written-2']);
    expect('printed' in onThePage.inRuns()[0]!).toBe(false);
  });
});

describe('a mutant read everywhere', () => {
  it('hands its mutant and its control what their grouped run printed', async () => {
    const suite = new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([]), (runName) => ({ runConsole: `printed by ${runName}`, check: '' }));
    const mutant = suite.mutate(scenario).without('the visitor receives 201').failing().everywhere();

    await suite.play();

    const [pair] = mutant.inRuns();
    expect(mutant.meantToFail).toBe(true);
    const printedFor = (subject: ScenarioInReport | ScenarioEverywhere) => ('printed' in subject ? (subject as ScenarioEverywhere).printed.runConsole : undefined);
    expect([pair!.mutant, pair!.control].map(printedFor)).toEqual(['printed by grouped-1', 'printed by grouped-1']);
  });
});

describe('the suite played with a file of its own changed', () => {
  const init = "initSemantics({ infra, systems: { mails, live } });\n";

  beforeEach(() => {
    fs.mkdirSync(path.join(base, 'semantics'));
    fs.writeFileSync(path.join(base, 'semantics', 'init.ts'), init);
  });

  it('plays once with the file changed, and gives it back as it was', async () => {
    const seen: string[] = [];
    const suite = new ReportSuite(features, (run) => {
      seen.push(`${run.name}: ${fs.readFileSync(path.join(base, 'semantics', 'init.ts'), 'utf8')}`);
      return played([{ name: scenario }]);
    }, () => modelWith([]));
    const edited = suite.edited('semantics/init.ts', [[', live }', ' }']]);

    await suite.play();

    expect(seen).toEqual([`as-written-1: ${init}`, "edited-e1: initSemantics({ infra, systems: { mails } });\n"]);
    expect(fs.readFileSync(path.join(base, 'semantics', 'init.ts'), 'utf8')).toBe(init);
    expect(edited.report.execution?.byScenario[scenario]?.status).toBe('passed');
  });

  it('plays once with several files changed together, and gives each back as it was', async () => {
    fs.writeFileSync(path.join(base, 'semantics', 'hooks.ts'), 'export {};\n');
    const seen: string[] = [];
    const suite = new ReportSuite(features, (run) => {
      seen.push(`${run.name}: ${fs.readFileSync(path.join(base, 'semantics', 'init.ts'), 'utf8')}${fs.readFileSync(path.join(base, 'semantics', 'hooks.ts'), 'utf8')}`);
      return played([{ name: scenario }]);
    }, () => modelWith([]));
    suite.editedTogether([
      { file: 'semantics/init.ts', replacements: [[', live }', ' }']] },
      { file: 'semantics/hooks.ts', replacements: [['export {};', "Before(() => 'skipped');"]] },
    ]);

    await suite.play();

    expect(seen).toEqual([`as-written-1: ${init}export {};\n`, "edited-e1: initSemantics({ infra, systems: { mails } });\nBefore(() => 'skipped');\n"]);
    expect([fs.readFileSync(path.join(base, 'semantics', 'init.ts'), 'utf8'), fs.readFileSync(path.join(base, 'semantics', 'hooks.ts'), 'utf8')]).toEqual([init, 'export {};\n']);
  });

  it('changes no file when one replacement of the set is not found', async () => {
    fs.writeFileSync(path.join(base, 'semantics', 'hooks.ts'), 'export {};\n');
    const suite = new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([]));
    suite.editedTogether([
      { file: 'semantics/init.ts', replacements: [[', live }', ' }']] },
      { file: 'semantics/hooks.ts', replacements: [['nowhere', '']] },
    ]);

    await expect(suite.play()).rejects.toThrow('"nowhere" is found 0 times in semantics/hooks.ts, not once.');
    expect(fs.readFileSync(path.join(base, 'semantics', 'init.ts'), 'utf8')).toBe(init);
  });

  it('reads a scenario of the edited suite on its own run, not on the suite as written', async () => {
    const suite = new ReportSuite(features, (run) => played([{ name: scenario, run: { status: run.name.startsWith('edited') ? 'failed' : 'passed' } }]), () => modelWith([]));
    const edited = suite.edited('semantics/init.ts', [[', live }', ' }']]);

    await suite.play();

    expect(edited.scenario(scenario).inRuns().map(({ model }) => model.execution?.byScenario[scenario]?.status)).toEqual(['failed']);
  });

  it('puts back a file a killed play left changed, before anything else', async () => {
    const file = path.join(base, 'semantics', 'init.ts');
    fs.copyFileSync(file, `${file}.before-mutation`);
    fs.writeFileSync(file, 'left changed');

    await new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([])).play();

    expect(fs.readFileSync(file, 'utf8')).toBe(init);
  });

  // A bus without its driver stops the run before any scenario; what it printed is the finding.
  it('keeps what a run that stopped before its scenarios printed, and refuses to read a report it has not', async () => {
    const suite = new ReportSuite(features, (run) => {
      if (run.name.startsWith('edited')) throw new RunStoppedBeforeScenarios('the run wrote no report', 'push:live has no driver');
      return played([{ name: scenario }]);
    }, () => modelWith([]));
    const edited = suite.edited('semantics/init.ts', [[', live }', ' }']]);

    await suite.play();

    expect(edited.stopped).toBe('push:live has no driver');
    expect(() => edited.report).toThrow('The suite edited in semantics/init.ts stopped before its scenarios: push:live has no driver');
  });

  it('says a run that played its scenarios did not stop', async () => {
    const suite = new ReportSuite(features, () => played([{ name: scenario }]), () => modelWith([]));
    const edited = suite.edited('semantics/init.ts', [[', live }', ' }']]);

    await suite.play();

    expect(() => edited.stopped).toThrow('The suite edited in semantics/init.ts did not stop: it played its scenarios.');
  });

  it('refuses a replacement whose text is not found exactly once', () => {
    expect(() => editedText(init, [['withPush', '']], 'semantics/init.ts')).toThrow('"withPush" is found 0 times in semantics/init.ts, not once.');
    expect(() => editedText('a a', [['a', 'b']], 'f')).toThrow('"a" is found 2 times in f, not once.');
  });
});

describe('the suite of a service', () => {
  it('says where its run as written lives, its own reading of the plays left whole', () => {
    const suite = reportMutations('apps/demo-shop/orders');

    expect(suite.asPlayed).toEqual({ service: path.resolve('apps/demo-shop/orders'), reports: path.join(os.tmpdir(), 'report-mutations', 'orders', 'as-written-1') });
    expect(typeof suite.played).toBe('function');
  });
});
