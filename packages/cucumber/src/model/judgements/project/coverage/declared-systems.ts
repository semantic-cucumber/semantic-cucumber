import type { SystemFamily } from '../../../../analysis/declarations/families';
import type { OutboundEffect, ScenarioModel } from '../../../scenario-model';
import type { StateSystem, SystemCoverage } from '../model';

// The elements of a screen are declared by the dozen and their names (`dom:`) already tell their family.
const READ_ON_SCREEN = 'ui';

export function declaredSystemsOf<System>(model: { readonly systems?: readonly System[]; readonly stateSystems?: readonly System[] }): System[] {
  return [...(model.systems ?? []), ...(model.stateSystems ?? [])];
}

export function modelSystemsOf(models: readonly ScenarioModel[], families: readonly SystemFamily[]): { readonly systems: SystemCoverage[]; readonly stateSystems: StateSystem[] } {
  const keepingAState = families.filter((family) => !family.outbound && family.family !== READ_ON_SCREEN);
  return {
    systems: systemsCoverage(models, families),
    stateSystems: [...new Map(keepingAState.map((family) => [family.system, { name: family.system, family: family.family }])).values()],
  };
}

function systemsCoverage(
  models: readonly ScenarioModel[],
  families: readonly SystemFamily[],
): SystemCoverage[] {
  const observed = new Map<string, OutboundEffect>();
  for (const model of models) {
    for (const write of model.writes) observed.set(write.system, write);
  }

  const byName = new Map<string, SystemCoverage>();
  // Declared outbound families first: they may stay silent.
  for (const family of families) {
    if (!family.outbound) continue;
    byName.set(family.system, { name: family.system, family: family.family, observed: false });
  }
  // Then what was observed, which also adds the HTTP partners.
  for (const write of observed.values()) {
    byName.set(write.system, { name: write.system, family: write.family, observed: true });
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
