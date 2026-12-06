import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import type { IndexedScenario } from '../../../../src/entry-points/lsp/scenarios/scenario-index';
import { searchScenarios } from '../../../../src/entry-points/lsp/scenarios/scenario-search';

const translate = createTranslator(CATALOGS.en, 'en');
const scenario = (name: string, findings: IndexedScenario['run'] extends infer Run ? (Run extends { findings: infer Findings } ? Findings : never) : never): IndexedScenario =>
  ({ file: `/project/${name}.feature`, relative: `${name}.feature`, name, line: 2, steps: 3, stepLines: [], tableRows: 0, systems: [], actors: [], actions: [], semanticSteps: 3, plainSteps: 0, undefinedSteps: 0, run: { status: 'passed', cases: [], findings, effects: [] }, text: name }) as IndexedScenario;

describe('the scenarios ranked by their defects', () => {
  // The finding moved to the Then that only reads the write: it is still an effect that no effect phrase checks.
  it('counts an effect that no effect phrase checks the same, whether a Then reads it as it stands or no step looks at it', () => {
    const view = searchScenarios([scenario('read', ['writeReadAsState']), scenario('unseen', ['silentEffect'])], { text: '', ranking: 'defects', filters: {} }, translate);

    expect(view.results.map((result) => result.reason)).toEqual(['1 effect that no effect phrase checks', '1 effect that no effect phrase checks']);
  });

  it('lists the defects of a scenario by kind, each counted, a failure apart from the warnings, under their total', () => {
    const failed = { ...scenario('failed', ['uncalledStub', 'uncalledStub', 'silentEffect']), run: { status: 'failed', cases: [], findings: ['uncalledStub', 'uncalledStub', 'silentEffect'], effects: [] } } as IndexedScenario;
    const view = searchScenarios([failed], { text: '', ranking: 'defects', filters: {} }, translate);

    expect(view.results[0]?.defects).toEqual({
      count: 4,
      intention: 'failed',
      items: [
        { count: 1, label: 'failure', intention: 'failed' },
        { count: 2, label: 'stubs never called', intention: 'warning' },
        { count: 1, label: 'effect that no effect phrase checks', intention: 'warning' },
      ],
    });
    expect(view.results[0]?.reason).toBe('1 failure · 2 stubs never called · 1 effect that no effect phrase checks');
  });

  it('gives its defects only to a scenario ranked by them', () => {
    const view = searchScenarios([scenario('unseen', ['silentEffect'])], { text: '', ranking: 'all', filters: {} }, translate);

    expect(view.results[0]).not.toHaveProperty('defects');
  });
});
