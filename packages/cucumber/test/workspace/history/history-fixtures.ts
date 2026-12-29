import type { ProjectSnapshot, SnapshotModel } from '../../../src/workspace/history/trends/project-snapshot';

/** A frozen model reduced to what a snapshot reads. */
export function frozenModel(overrides: Partial<Record<keyof SnapshotModel, unknown>> = {}): SnapshotModel {
  return {
    corpus: { features: 2, scenarios: 16, actions: 2, scenariosWithoutModel: 0, inheritedScenarios: 0, unnamedActions: 0 },
    synthesis: {
      score: { coveredCases: 9, totalCases: 18, percent: 50, actions: 2, complete: 0 },
      onlyNominal: 0,
      domains: [{ domain: 'ordering', actions: 2, events: 0, coveredCases: 9, totalCases: 18, percent: 50 }],
      questions: [],
      nominal: { percent: 0, nominalScenarios: 0, totalScenarios: 0, dense: [] },
    },
    http: { total: 4, covered: 3, percent: 75, excluded: 0, untested: [{ method: 'delete', path: '/orders/{id}' }], routes: [{ method: 'delete', path: '/orders/{id}' }], orphans: [], actionsWithoutRoute: 0 },
    quality: { percent: 80, scenarios: 16, withoutModel: 0, byDomain: [{ domain: 'ordering', percent: 80, scenarios: 16 }] },
    actions: [
      {
        name: 'Cancel an order',
        domain: 'ordering',
        cases: [
          { kind: 'nominal', expected: true, covered: true, applies: true },
          { kind: 'forbidden', expected: true, covered: false, applies: true },
          { kind: 'notFound', expected: true, covered: false, applies: false },
          { kind: 'badRequest', expected: false, covered: true, applies: true },
        ],
      },
    ],
    execution: { summary: { passed: 15, failed: 1, pending: 0, skipped: 0, other: 0, total: 16, variants: 0, durationMs: 809.69 } },
    ...overrides,
  } as unknown as SnapshotModel;
}

export function snapshot(overrides: Partial<ProjectSnapshot> = {}, revision: Partial<ProjectSnapshot['revision']> = {}): ProjectSnapshot {
  return {
    format: 2,
    at: '2026-10-06T10:00:00.000Z',
    revision: { commit: 'abc123', branch: 'main', dirty: false, ...revision },
    played: { stack: '' },
    measuredBy: { kind: 'local', id: 'laptop' },
    origin: 'run',
    measures: { scenarios: 16, semanticPercent: 80 },
    domains: [],
    useCases: [],
    ...overrides,
  };
}
