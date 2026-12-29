import type { SystemFamily } from '../../../../analysis/declarations/families';
import type { ScenarioModel, StateEffect } from '../../../scenario-model';
import { soleActOf } from '../outbound';

/** By act, the changes of its own states its scenarios check, under the rule the outbound writes follow. */
export function buildStateChangesByAct(
  models: readonly ScenarioModel[],
  corpus: { readonly front: boolean },
  keepsStateChange: (change: StateEffect) => boolean,
): ReadonlyMap<string, readonly StateEffect[]> {
  const byAct = new Map<string, Map<string, StateEffect>>();
  for (const model of models) {
    const act = soleActOf(model, corpus);
    const kept = (model.stateChanges ?? []).filter(keepsStateChange);
    if (act === undefined || kept.length === 0) continue;
    const ofAct = byAct.get(act) ?? new Map<string, StateEffect>();
    for (const change of kept) ofAct.set(change.key, change);
    byAct.set(act, ofAct);
  }
  return new Map([...byAct].map(([act, changes]) => [act, sortStateChanges([...changes.values()])]));
}

/**
 * A state of a system the project declares, but not what a page shows: that is what the act was for, no side effect.
 * An identifier the analysis could not resolve has no family declared, and is left out with it.
 */
export function keepsStateChangeOn(families: readonly SystemFamily[]): (change: StateEffect) => boolean {
  const declared = new Set(families.map((family) => family.system));
  return (change) => declared.has(change.system) && change.family !== 'ui';
}

function sortStateChanges(changes: readonly StateEffect[]): StateEffect[] {
  return [...changes].sort((one, other) => one.key.localeCompare(other.key));
}
