import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import { buildReportModel } from '../../../../src/model/judgements/project/model';
import { parseRunModel, reportsOf, RunModels } from '../../../../src/entry-points/lsp/runs/run-models';
import { diskSources } from '../../../../src/analysis/sources/project-sources';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { writeFrozenModel } from '../../../../src/model/facts/run/frozen-model';

describe('a run model, as an editor reads it', () => {
  it('reads a run frozen as its facts as the report judges them', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-'));
    const analysis = { models: [], actions: [], events: [], featureFiles: 1, stepFiles: 1, editor: {} } as unknown as CheckResult;
    const runs = [{ feature: 'features/a.feature', scenario: 'One', line: 3, status: 'failed', durationMs: 4, uncalledStubs: ['catalog:getProduct'] }] as ScenarioRun[];

    const { destination } = writeFrozenModel(directory, 'shop', analysis, runs);

    expect(parseRunModel(fs.readFileSync(destination, 'utf8'), destination)?.execution?.byScenario).toEqual({
      'features/a.feature:3|One': { status: 'failed', durationMs: 4, uncalledStubs: ['catalog:getProduct'] },
    });
  });

  it('finds a scenario that plays several acts among the scenarios of the suite, with its acts in order', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-acts-'));
    const act = (text: string, line: number) => ({ text, role: 'action', semantic: true, line, operation: 'ActorPerforms' });
    const twoActs = {
      feature: 'features/a.feature', scenario: 'Two', line: 3, key: 'features/a.feature:3|Two',
      actors: ['customer'], actions: ['Cancel an order', 'Read an order'], outcomes: [], entities: [],
      actorSettings: [], resourceScope: [], resourceScopeExplicit: false, writes: [], dependencies: [],
      gherkin: [act('the customer cancels the order', 5), act('the customer reads the order', 6)],
    };
    const analysis = { models: [twoActs], actions: [], events: [], featureFiles: 1, stepFiles: 1, editor: {} } as unknown as CheckResult;
    const runs = [{ feature: 'features/a.feature', scenario: 'Two', line: 3, status: 'passed', durationMs: 4 }] as ScenarioRun[];
    writeFrozenModel(directory, 'shop', analysis, runs);

    const found = new RunModels(directory, diskSources, (file) => fs.statSync(file).mtimeMs).find({ feature: 'features/a.feature', scenario: 'Two', line: 3, homonyms: [3] });

    expect(found?.scenario).toMatchObject({ scenario: 'Two', playedActs: ['the customer cancels the order', 'the customer reads the order'] });
    expect(found?.execution?.status).toBe('passed');
  });

  it('is none for a JSON file of another shape, whatever its name', () => {
    expect(parseRunModel(JSON.stringify({ runs: [] }), 'other.json')).toBeUndefined();
  });
});

describe('the run of a scenario of the editor', () => {
  const FEATURE = 'features/a.feature';
  const played = (line: number, name: string, titleLine = line) => ({ key: `${FEATURE}:${line}|${name}`, scenario: name, feature: FEATURE, line: titleLine });
  const SCENARIOS = [played(3, 'One'), played(6, 'Same'), played(9, 'Same'), played(15, 'Alice orders 1 items', 12), played(16, 'Alice orders 2 items', 12)];

  function runsOf(durations: Readonly<Record<string, number>>): RunModels {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-join-'));
    const model = {
      ...buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult),
      scenarios: SCENARIOS,
      execution: { byScenario: Object.fromEntries(SCENARIOS.map(({ key }) => [key, { status: 'passed', durationMs: durations[key] ?? 1 }])) },
    };
    fs.writeFileSync(path.join(directory, 'run.model.json'), JSON.stringify(model));
    return new RunModels(directory, diskSources, (file) => fs.statSync(file).mtimeMs);
  }
  const alone = (scenario: string, line: number) => ({ feature: FEATURE, scenario, line, homonyms: [line] });
  const durationAt = (runs: RunModels, scenario: string, line = 1) => runs.find(alone(scenario, line))?.execution?.durationMs;

  it('is each example row of an outline its own, though the model files them all under its heading', () => {
    const runs = runsOf({ [`${FEATURE}:15|Alice orders 1 items`]: 41, [`${FEATURE}:16|Alice orders 2 items`]: 42 });

    expect(durationAt(runs, 'Alice orders 1 items')).toBe(41);
    expect(durationAt(runs, 'Alice orders 2 items')).toBe(42);
  });

  it('is found by its name, whatever line the run played it at', () => {
    expect(durationAt(runsOf({ [`${FEATURE}:3|One`]: 7 }), 'One')).toBe(7);
  });

  it('is none for a scenario renamed or added, whatever played at its line', () => {
    expect(runsOf({}).find(alone('Two', 3))).toBeUndefined();
  });

  describe('between scenarios of one name', () => {
    const SAME = [played(20, 'Same'), played(30, 'Same')];
    const sameRuns = () => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-same-'));
      const model = {
        ...buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult),
        scenarios: SAME,
        execution: { byScenario: Object.fromEntries(SAME.map(({ key, line }) => [key, { status: 'passed', durationMs: line }])) },
      };
      fs.writeFileSync(path.join(directory, 'run.model.json'), JSON.stringify(model));
      return new RunModels(directory, diskSources, (file) => fs.statSync(file).mtimeMs);
    };
    const durationsAt = (homonyms: readonly number[]) => {
      const runs = sameRuns();
      return homonyms.map((line) => runs.find({ feature: FEATURE, scenario: 'Same', line, homonyms })?.execution?.durationMs);
    };

    it('is the one of the same rank when there are as many, whatever lines moved them', () => {
      expect(durationsAt([27, 37])).toEqual([20, 30]);
    });

    it('leaves them all without run when one was added since: which is which, nothing tells', () => {
      expect(durationsAt([3, 23, 33])).toEqual([undefined, undefined, undefined]);
    });

    it('leaves without run the one left when another was removed since', () => {
      expect(durationsAt([23])).toEqual([undefined]);
    });
  });
});

describe('the checklist of a use case, as an editor reads it', () => {
  const emptyModel = () => buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult);
  const scenarioOf = (line: number) => ({ key: `features/a.feature:${line}|S${line}`, scenario: `S${line}`, feature: 'features/a.feature', line });

  /** A model that knows the scenarios at `known` and played those at `played`, marked by the number of cases it covers. */
  function written(directory: string, name: string, at: string, known: readonly number[], played: readonly number[], covered: number, said: 'whole' | 'part' = played.length < known.length ? 'part' : 'whole', endedAt = at): void {
    const model = {
      ...emptyModel(),
      scenarios: known.map(scenarioOf),
      actions: [{ name: 'Cancel an order', constant: 'cancelOrder', cases: [{ kind: 'nominal', expected: true, covered: true, applies: true, scenarios: covered }] }],
      execution: { suitePlayed: said, summary: { endedAt: Date.parse(endedAt) }, byScenario: Object.fromEntries(played.map((line) => [scenarioOf(line).key, { status: 'passed' }])) },
    };
    const file = path.join(directory, `${name}.model.json`);
    fs.writeFileSync(file, JSON.stringify(model));
    fs.utimesSync(file, new Date(at), new Date(at));
  }

  const read = (directory: string) => new RunModels(directory, diskSources, (file) => fs.statSync(file).mtimeMs).checklistOf('cancelOrder', 'Cancel an order');
  const coveredIn = (directory: string) => read(directory)?.action.cases[0]?.scenarios;

  it('comes from the last run of the whole suite, not from an older one that played more scenarios since deleted', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'older', '2026-10-01T10:00:00Z', [3, 9, 15], [3, 9, 15], 3);
    written(directory, 'suite', '2026-11-01T10:00:00Z', [3, 9], [3, 9], 2);

    expect(coveredIn(directory)).toBe(2);
  });

  // A git clone, or a restored cache, dates the files of a reports folder in an order of its own.
  it('comes from the run of the whole suite that ended last, whatever the dates of the files', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'older', '2026-12-01T10:00:00Z', [3, 9], [3, 9], 3, 'whole', '2026-10-01T10:00:00Z');
    written(directory, 'newer', '2026-11-01T10:00:00Z', [3, 9], [3, 9], 2, 'whole', '2026-10-02T10:00:00Z');

    expect(coveredIn(directory)).toBe(2);
    expect(read(directory)?.ranAt).toBe(Date.parse('2026-10-02T10:00:00Z'));
  });

  it('comes from the last run of the whole suite, not from a later run of one scenario: that one counts its own cases alone', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'suite', '2026-11-01T10:00:00Z', [3, 9], [3, 9], 2);
    written(directory, 'one-scenario', '2026-11-02T10:00:00Z', [3, 9], [9], 1);

    expect(coveredIn(directory)).toBe(2);
  });

  it('comes from the last run that says it played the whole suite, though the analysis knows a scenario the project never plays', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'older', '2026-10-01T10:00:00Z', [3, 9, 15], [3, 9, 15], 3);
    written(directory, 'suite', '2026-11-01T10:00:00Z', [3, 9, 15], [3, 9], 2, 'whole');

    expect(coveredIn(directory)).toBe(2);
  });

  it('comes from the run that played the most scenarios when none played the whole suite', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'two', '2026-11-01T10:00:00Z', [3, 9, 15], [3, 9], 2);
    written(directory, 'one', '2026-11-02T10:00:00Z', [3, 9, 15], [9], 1);

    expect(coveredIn(directory)).toBe(2);
  });

  it('says when the run it is read from was played', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-checklist-'));
    written(directory, 'suite', '2026-11-01T10:00:00Z', [3, 9], [3, 9], 2);
    written(directory, 'one-scenario', '2026-11-02T10:00:00Z', [3, 9], [9], 1);

    expect(read(directory)?.ranAt).toBe(Date.parse('2026-11-01T10:00:00Z'));
  });
});

describe('the reports folder the editor reads the models in', () => {
  it('is the one the project configures, whatever else its file holds that cannot be used', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-reports-'));
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ reports: 'out', root: 5 }));

    expect(reportsOf(project)).toBe(path.join(project, 'out'));

    fs.rmSync(project, { recursive: true, force: true });
  });

  it('is reports/ when the project configures none', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'run-models-reports-'));

    expect(reportsOf(project)).toBe(path.join(project, 'reports'));

    fs.rmSync(project, { recursive: true, force: true });
  });
});
