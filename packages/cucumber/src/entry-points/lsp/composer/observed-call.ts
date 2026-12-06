import type { Translator } from '../../../i18n';
import { composerObservation, touchOf, type ObservedComposedStep } from './composer-observation';
import type { ObservedCall } from '../wizards/definition/definition-context';
import type { ComposedScenario, ObservedItem } from '../protocol';
import type { ObservedScenario, Touch } from '../../../model/facts/run/observed-run';

/** The call to an API no operation declares that the author put on this step of the scenario, as the run observed it. */
export function observedCallOn(steps: readonly ObservedComposedStep[], observed: ObservedScenario, scenario: ComposedScenario, line: number, translate: Translator): ObservedCall | undefined {
  const { item, touch } = itemsPlacedOn(steps, observed, scenario, line, translate).find((placed) => placed.item.family === 'api' && placed.item.system === undefined) ?? {};
  if (item === undefined || (touch?.kind !== 'call' && touch?.kind !== 'mock')) return undefined;
  const path = item.route?.proposed ?? (touch.kind === 'call' ? touch.path : (touch.path?.value ?? '/'));
  return { method: touch.method, path, ...(item.operation === undefined ? {} : { operation: item.operation }), reads: touch.kind === 'mock' || touch.reads === true };
}

/** The items placed on this step of the scenario, each with what the run saw it touch. */
export function itemsPlacedOn(
  steps: readonly ObservedComposedStep[],
  observed: ObservedScenario,
  scenario: ComposedScenario,
  line: number,
  translate: Translator,
): { readonly item: ObservedItem; readonly touch: Touch | undefined }[] {
  const { observation } = composerObservation(steps, observed, scenario.assignments ?? [], translate, scenario.detached ?? []);
  const items = observation.placed.find((placed) => placed.line === line && !placed.fromBackground)?.items ?? [];
  return items.map((item) => ({ item, touch: touchOf(observed, item.id) }));
}
