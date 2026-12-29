import type { OutboundEffect, ScenarioModel } from '../../scenario-model';
import { playsSeveralActs } from '../../acts';

/**
 * A write is attributed to an act only when the scenario has exactly one: a wrong view is worse than a silent one.
 * Scenarios that cannot be attributed are listed apart, never hidden, or the silence would read as "nobody writes".
 */
export interface ActWrites {
  readonly act: string;
  readonly effects: readonly OutboundEffect[];
}

export interface AmbiguousWrite {
  readonly feature: string;
  readonly scenario: string;
  readonly effects: readonly OutboundEffect[];
  readonly reason: 'several acts' | 'no act';
}

export interface Outbound {
  readonly attributed: readonly ActWrites[];
  readonly ambiguous: readonly AmbiguousWrite[];
}

export function buildOutbound(models: readonly ScenarioModel[], corpus: { readonly front: boolean } = { front: false }): Outbound {
  const writesByAct = new Map<string, Map<string, OutboundEffect>>();
  const ambiguous: AmbiguousWrite[] = [];

  for (const model of models) {
    if (model.writes.length === 0) continue;

    const act = soleActOf(model, corpus);
    if (act !== undefined) {
      const effectsOfAct = writesByAct.get(act) ?? new Map<string, OutboundEffect>();
      for (const effect of model.writes) effectsOfAct.set(keyOf(effect), effect);
      writesByAct.set(act, effectsOfAct);
      continue;
    }

    ambiguous.push({
      feature: model.feature,
      scenario: model.scenario,
      effects: model.writes,
      reason: model.actions.length === 0 ? 'no act' : 'several acts',
    });
  }

  const attributed: ActWrites[] = [...writesByAct.entries()]
    .map(([act, effects]) => ({ act, effects: sortEffects([...effects.values()]) }))
    .sort((a, b) => a.act.localeCompare(b.act));

  return { attributed, ambiguous };
}

/** The one act a scenario plays, the only one its effects can be attributed to: a wrong view is worse than a silent one. */
export function soleActOf(model: Pick<ScenarioModel, 'actions'> & Parameters<typeof playsSeveralActs>[0], corpus: { readonly front: boolean }): string | undefined {
  return model.actions.length === 1 && !playsSeveralActs(model, corpus) ? model.actions[0] : undefined;
}

const keyOf = (effect: OutboundEffect): string => `${effect.system}·${effect.label}`;

const sortEffects = (effects: OutboundEffect[]): OutboundEffect[] =>
  [...effects].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
