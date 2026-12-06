import type { MessageKey, Translator } from '../../../i18n';
import { observedItem, stepWords } from './observed-items';
import type { ComposerObservation, ObservedAssignment, ObservedFamily, ObservedItem, PlacedItems } from '../protocol';
import type { ObservedScenario, ObservedStep, Touch } from '../../../model/facts/run/observed-run';

/** A step of the composer, as far as placing what a run observed needs. */
export interface ObservedComposedStep {
  readonly line: number;
  readonly keyword: 'Given' | 'When' | 'Then';
  readonly text: string;
  readonly fromBackground: boolean;
}

export interface StepBadge {
  readonly line: number;
  readonly fromBackground: boolean;
  readonly blocking: number;
  readonly proposed: number;
}

const FAMILIES: readonly ObservedFamily[] = ['db', 'api', 'messages'];

/**
 * What an observed run gives the composer: what each Given touched on its box, what the act touched left to drop
 * on a Then — or on the Then the author dropped it on —, and on each box the decisions and the proposals it carries.
 */
export function composerObservation(
  steps: readonly ObservedComposedStep[],
  observed: ObservedScenario,
  assignments: readonly ObservedAssignment[],
  translate: Translator,
  detached: readonly string[] = [],
): { readonly observation: ComposerObservation; readonly badges: readonly StepBadge[] } {
  const matched = matchedSteps(steps, observed.steps);
  const givenOf = (played: ObservedStep) => {
    const given = matched.get(played);
    return given !== undefined && played.phase === 'given' && given.keyword === 'Given' ? given : undefined;
  };
  const postedByGivens = new Set(
    observed.steps.flatMap((played, index) =>
      givenOf(played) === undefined ? [] : played.touched.flatMap((touch, at) => (touch.kind === 'mock' && touch.change !== 'removed' && !detached.includes(`${index}:${at}`) ? [touch.id] : [])),
    ),
  );
  const assignedTo = (id: string) => {
    const assigned = assignments.find((assignment) => assignment.item === id);
    return assigned === undefined ? undefined : steps.find((step) => !step.fromBackground && step.keyword !== 'When' && step.line === assigned.line);
  };
  const served = new Map<string, number>();
  const onBoxes = new Map<ObservedComposedStep, ObservedItem[]>();
  const unplaced: ObservedItem[] = [];
  const readsOutside: ObservedItem[] = [];
  const place = (step: ObservedComposedStep, item: ObservedItem) => onBoxes.set(step, [...(onBoxes.get(step) ?? []), item]);

  observed.steps.forEach((played, index) => {
    played.touched.forEach((touch, at) => {
      const id = `${index}:${at}`;
      const dropped = assignedTo(id);
      const given = detached.includes(id) ? undefined : givenOf(played);
      const servedBy = readServedBy(touch);
      if (dropped !== undefined) place(dropped, observedItem(touch, id, dropped.keyword === 'Given' ? 'given' : 'then', stepWords(dropped.text), translate));
      else if (given !== undefined) place(given, observedItem(touch, id, 'given', stepWords(played.text), translate));
      // A read is an input of the act: on the Given whose mock answered it, else apart from the effects.
      else if (servedBy !== undefined && postedByGivens.has(servedBy)) served.set(servedBy, (served.get(servedBy) ?? 0) + (touch.kind === 'call' ? touch.count : 0));
      else if (servedBy !== undefined) readsOutside.push(observedItem(touch, id, played.phase, stepWords(played.text), translate));
      else unplaced.push(observedItem(touch, id, played.phase, stepWords(played.text), translate));
    });
  });
  const withServed = (item: ObservedItem, touch: Touch | undefined) => {
    const count = touch?.kind === 'mock' ? served.get(touch.id) : undefined;
    return count === undefined ? item : { ...item, served: count };
  };
  for (const [step, items] of onBoxes) onBoxes.set(step, items.map((item) => withServed(item, touchOf(observed, item.id))));

  const placed = steps.filter((step) => onBoxes.has(step)).map((step) => placedOn(step, onBoxes.get(step) ?? []));
  return {
    observation: {
      placed,
      unplaced: FAMILIES.map((family) => ({ family, label: translate(`editor.observed.group.${family}` as MessageKey), items: unplaced.filter((item) => item.family === family) })).filter(
        (group) => group.items.length > 0,
      ),
      ...(readsOutside.length === 0 ? {} : { reads: { label: translate('editor.observed.group.reads'), items: readsOutside } }),
    },
    badges: placed.map(({ line, fromBackground, items, unlinkedWords }) => ({
      line,
      fromBackground,
      blocking: items.reduce((sum, item) => sum + item.decisions, 0) + (unlinkedWords?.length ?? 0),
      proposed: items.reduce((sum, item) => sum + item.proposals, 0),
    })),
  };
}

function placedOn(step: ObservedComposedStep, items: readonly ObservedItem[]): PlacedItems {
  const tied = new Set(items.flatMap((item) => item.fields.flatMap((field) => (field.word === undefined ? [] : [field.word]))));
  const unlinkedWords = stepWords(step.text).filter((word) => !tied.has(word));
  return { line: step.line, fromBackground: step.fromBackground, items, ...(unlinkedWords.length === 0 ? {} : { unlinkedWords }) };
}

/** Each observed step to the composed step it still is: the same text, in the same order, the Background apart. */
function matchedSteps(steps: readonly ObservedComposedStep[], played: readonly ObservedStep[]): Map<ObservedStep, ObservedComposedStep> {
  const matched = new Map<ObservedStep, ObservedComposedStep>();
  let next = 0;
  for (const step of played) {
    const found = steps.findIndex((candidate, index) => index >= next && candidate.text === step.text && candidate.fromBackground === step.fromBackground);
    if (found === -1) continue;
    matched.set(step, steps[found]!);
    next = found + 1;
  }
  return matched;
}

/** The mock that answered a read of the act, `''` when none did; undefined for a write, or a call of an older run, which does not say. */
function readServedBy(touch: Touch): string | undefined {
  return touch.kind === 'call' && touch.reads === true ? (touch.servedBy?.id ?? '') : undefined;
}

export function touchOf(observed: ObservedScenario, id: string): Touch | undefined {
  const [step, at] = id.split(':').map(Number);
  return observed.steps[step ?? -1]?.touched[at ?? -1];
}
