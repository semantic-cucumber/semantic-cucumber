import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { systemsInputOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/system-view';

const modelWith = (over: Partial<Record<string, unknown>>): ReportModel =>
  ({ scenarios: [], scenariosWithOneAct: [], execution: null, systems: [], pages: [], ...over }) as unknown as ReportModel;

describe('what the systems screen reads in the model of the page', () => {
  it('lists a system the model declares though no scenario touches it, with its nature', () => {
    const input = systemsInputOf(modelWith({ systems: [{ name: 'payments', family: 'partner', observed: true }] }));

    expect(input.entries.map((entry) => [entry.name, entry.family, entry.scenarioKeys])).toEqual([['payments', 'partner', []]]);
  });

  it('is offered to a back-end project, not to a project that declares pages of a front', () => {
    expect(systemsInputOf(modelWith({})).offered).toBe(true);
    expect(systemsInputOf(modelWith({ pages: [{ kind: 'page', name: 'Cart' }] })).offered).toBe(false);
  });
});
