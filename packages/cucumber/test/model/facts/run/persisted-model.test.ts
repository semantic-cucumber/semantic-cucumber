import { describe, expect, it } from 'vitest';
import { factsIn, persistedModelOf } from '../../../../src/model/facts/run/persisted-model';

const SCENARIO = { scenario: 'Cancel an order', line: 3, actors: ['customer'], outcomes: ['200'], entities: [], actorSettings: [], resourceScope: [], resourceScopeExplicit: false, writes: [], dependencies: [] };
const RUN = { feature: 'test/integration/features/orders.feature', scenario: 'Cancel an order', line: 3, status: 'passed', durationMs: 12 };

/** A model as version 0.1.2 writes it, the diagnostics of check left out but one. */
const MODEL_OF_0_1_2 = {
  format: 2,
  libraryVersion: '0.1.2',
  project: 'orders',
  analysis: {
    featureFiles: 1,
    stepFiles: 1,
    models: [{ ...SCENARIO, feature: 'features/orders.feature', key: 'orders.feature:3|Cancel an order', actions: ['Cancel an order'], performances: [{ action: 'Cancel an order', actor: 'customer' }], triggerChoices: [{ action: 'Cancel an order', trigger: 'http' }] }],
    actions: [{ description: 'Cancel an order' }],
    events: [],
    families: [],
    actorKinds: {},
    orphanDomains: [],
    unmatched: [{ occurrence: { text: 'an order', feature: 'features/orders.feature', key: 'orders.feature:3|Cancel an order' }, unknownTypes: [] }],
  },
  run: { version: 2, runs: [{ ...RUN, stack: 'mysql', endedAt: Date.UTC(2026, 11, 18, 9) }] },
  revision: { commit: 'a1', clean: true },
};

describe('a model written by a published version', () => {
  const read = factsIn(MODEL_OF_0_1_2, 'orders.model.json')!;

  it('gives the facts it froze, and the revision whose branch it did not tell', () => {
    expect(read).toMatchObject({ libraryVersion: '0.1.2', project: 'orders', suiteFolder: 'test/integration', revision: { commit: 'a1', branch: null, dirty: false } });
    expect(read.analysis.models).toEqual(MODEL_OF_0_1_2.analysis.models);
    expect(read.analysis.actions).toEqual(MODEL_OF_0_1_2.analysis.actions);
    expect(read.analysis.unmatched).toEqual(MODEL_OF_0_1_2.analysis.unmatched);
  });

  it('would be written today with the names of the format and its paths from the project’s root', () => {
    const { analysis, run, ...facts } = persistedModelOf(read);

    expect(facts).toEqual({ format: 3, libraryVersion: '0.1.2', project: 'orders', suiteFolder: 'test/integration', revision: { commit: 'a1', branch: null, dirty: false } });
    expect(run).toEqual({ format: 3, runs: [{ ...RUN, played: { stack: 'mysql' }, endedAt: '2026-12-18T09:00:00.000Z' }] });
    expect(analysis.useCases).toEqual([{ description: 'Cancel an order' }]);
    expect(analysis.models).toEqual([
      {
        ...SCENARIO,
        feature: 'test/integration/features/orders.feature',
        scenarioKey: 'orders.feature:3|Cancel an order',
        useCases: ['Cancel an order'],
        performances: [{ useCase: 'Cancel an order', actor: 'customer' }],
        triggerChoices: [{ useCase: 'Cancel an order', trigger: 'http' }],
      },
    ]);
    expect(analysis.unmatched[0]?.occurrence).toMatchObject({ feature: 'test/integration/features/orders.feature', scenarioKey: 'orders.feature:3|Cancel an order' });
  });

  it('finds the folder of the suite that every feature played agrees with', () => {
    const scenario = MODEL_OF_0_1_2.analysis.models[0]!;
    const features = ['orders.feature', 'features/orders.feature'];
    const model = { ...MODEL_OF_0_1_2, analysis: { ...MODEL_OF_0_1_2.analysis, models: features.map((feature) => ({ ...scenario, feature })) } };
    const played = (feature: string) => ({ ...RUN, feature });

    expect(factsIn({ ...model, run: { version: 2, runs: features.map((feature) => played(`suite/features/${feature}`)) } }, 'm.json')?.suiteFolder).toBe('suite/features');
    expect(factsIn({ ...model, run: { version: 2, runs: [played('../elsewhere/orders.feature')] } }, 'm.json')?.suiteFolder).toBe('');
  });

  it('is read as it is when nothing ran, its paths from the suite', () => {
    const { run: _run, revision: _revision, ...before } = MODEL_OF_0_1_2;

    expect(factsIn(before, 'orders.model.json')).toMatchObject({ suiteFolder: '', analysis: { models: [{ feature: 'features/orders.feature' }] } });
  });

  // Version 0.1.0 told the roles of a scenario otherwise under the same number.
  it('is refused as too old when its scenarios say no setting of their actors', () => {
    const { actorSettings: _actorSettings, ...scenario } = MODEL_OF_0_1_2.analysis.models[0]!;

    expect(() => factsIn({ ...MODEL_OF_0_1_2, analysis: { ...MODEL_OF_0_1_2.analysis, models: [scenario] } }, 'orders.model.json')).toThrow(expect.objectContaining({ file: 'orders.model.json', format: 2, known: 3 }));
  });
});
