import { describe, expect, it } from 'vitest';
import { buildExecution, type ScenarioRun } from '../../../../../src/model/facts/run/execution';
import { wayCoverage } from '../../../../../src/model/judgements/project/coverage/way-coverage';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const opensTheBoard = { ways: { step: 'the member opens the tasks board', ways: ['the direct URL', 'the Tâches tab'] } };
const scenario = (name: string, steps: readonly object[] = [opensTheBoard]) => ({
  key: scenarioKey('features/tasks.feature', 3, name),
  feature: 'features/tasks.feature',
  scenario: name,
  gherkin: steps,
});
const run = (name: string, status: ScenarioRun['status'] = 'passed'): ScenarioRun => ({ feature: 'features/tasks.feature', scenario: name, line: 3, status, durationMs: 1 });

describe('wayCoverage', () => {
  const scenarios = [scenario('Créer'), scenario('Supprimer'), scenario('Sans façon', [{}])];

  it('plays the default way in every scenario using the step, and only it', () => {
    const execution = buildExecution([run('Créer'), run('Supprimer'), run('Sans façon')]);
    const [step] = wayCoverage(scenarios, execution);

    expect(step?.step).toBe('the member opens the tasks board');
    expect(step?.ways[0]).toEqual({
      way: 'the direct URL',
      isDefault: true,
      runs: [
        { scenario: 'Créer', scenarioKey: 'features/tasks.feature:3|Créer', key: 'features/tasks.feature:3|Créer', status: 'passed' },
        { scenario: 'Supprimer', scenarioKey: 'features/tasks.feature:3|Supprimer', key: 'features/tasks.feature:3|Supprimer', status: 'passed' },
      ],
    });
  });

  it('ties another way to the variants that played it, with their status', () => {
    const execution = buildExecution([run('Créer'), run('Supprimer'), run('Créer · via the Tâches tab', 'failed')]);

    expect(wayCoverage(scenarios, execution)[0]?.ways[1]).toEqual({
      way: 'the Tâches tab',
      isDefault: false,
      runs: [{ scenario: 'Créer', scenarioKey: 'features/tasks.feature:3|Créer', key: 'features/tasks.feature:3|Créer · via the Tâches tab', status: 'failed' }],
    });
  });

  it('shows a way declared but never played with no execution', () => {
    expect(wayCoverage(scenarios, buildExecution([run('Créer')]))[0]?.ways[1]?.runs).toEqual([]);
  });

  it('makes do with the declaration without a run', () => {
    const [step] = wayCoverage(scenarios, null);

    expect(step?.ways.map((way) => way.runs.length)).toEqual([2, 0]);
  });

  it('ignores a corpus without ways', () => {
    expect(wayCoverage([scenario('Sans façon', [{}])], null)).toEqual([]);
  });
});

describe('a run whose When a refusal cut short', () => {
  it('says so on the way it played, for that step only', () => {
    const execution = buildExecution([{ ...run('Créer'), cutWaySteps: ['the member opens the tasks board'] }, { ...run('Supprimer'), cutWaySteps: ['another step'] }]);

    expect(wayCoverage([scenario('Créer'), scenario('Supprimer')], execution)[0]?.ways[0]?.runs.map((each) => each.cutShort)).toEqual([true, undefined]);
  });
});
