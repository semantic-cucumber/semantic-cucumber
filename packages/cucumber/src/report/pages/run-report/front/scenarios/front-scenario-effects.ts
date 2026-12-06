import type { CatalogText, ViewText } from '../../../../../support/view-text';
import { unjudgedEffectsOf, unverifiedEffectsOf } from '../../../../../model/judgements/project/migration/unverified-effects';
import { writesReadAsStateOf, type WriteReadAsState } from '../../../../../model/judgements/project/migration/writes-read-as-state';
import { changeSaidOf, type PayloadEffect } from '../../back/explorer/screens/scenario/payload/payload-view';

/** What a front scenario's run left that no phrase checked: its holes, and the effects no gesture in particular owns. */
export interface FrontRunEffects {
  readonly status?: string;
  readonly silentEffects?: readonly PayloadEffect[];
  readonly otherReactions?: readonly PayloadEffect[];
}

export interface FrontEffectLine {
  readonly system: string;
  readonly change: ViewText;
  readonly payloads: readonly PayloadEffect[];
  /** Under a hole a Then only read as it stands: that step, and the verb that checks the write. */
  readonly advice?: CatalogText;
}

type ReadingSteps = Parameters<typeof writesReadAsStateOf>[0];

export interface FrontEffectsGroup {
  readonly label: CatalogText;
  readonly lines: readonly FrontEffectLine[];
}

export interface FrontScenarioEffectsScreen {
  readonly unchecked: FrontEffectsGroup | null;
  /** What a scenario that did not pass left: it stopped before its checks, so nothing calls them holes. */
  readonly observed: FrontEffectsGroup | null;
  /** Folded: what a page wrote while it opened, and the effects of gestures outside a use case or of two plays, which say nothing about who wrote them. */
  readonly others: FrontEffectsGroup | null;
}

export function frontScenarioEffectsOf(run: FrontRunEffects, steps: ReadingSteps = []): FrontScenarioEffectsScreen | null {
  const holes = unverifiedEffectsOf(run);
  const readAsState = writesReadAsStateOf(steps, run as Parameters<typeof writesReadAsStateOf>[1]);
  const observed = unjudgedEffectsOf(run);
  const others = run.otherReactions ?? [];
  if (holes.length === 0 && observed.length === 0 && others.length === 0) return null;
  return {
    unchecked: holes.length === 0 ? null : { label: { key: 'front.scenario.unchecked' }, lines: holes.map((hole) => holeLineOf(hole, readAsState)) },
    observed: observed.length === 0 ? null : { label: { key: 'front.scenario.observed' }, lines: observed.map(lineOf) },
    others: others.length === 0 ? null : { label: { key: 'front.scenario.otherEffects', params: { count: others.length } }, lines: others.map(lineOf) },
  };
}

function lineOf(effect: PayloadEffect): FrontEffectLine {
  return { system: effect.system, change: changeSaidOf(effect), payloads: [effect] };
}

function holeLineOf(effect: PayloadEffect, readAsState: readonly WriteReadAsState[]): FrontEffectLine {
  const advised = readAsState.find((advice) => advice.written === ((effect as { systemKey?: string }).systemKey ?? effect.system));
  return advised === undefined ? lineOf(effect) : { ...lineOf(effect), advice: { key: advised.guessed ? 'front.scenario.readAsStateGuessed' : 'front.scenario.readAsState', params: { step: advised.step, verb: advised.verb } } };
}
