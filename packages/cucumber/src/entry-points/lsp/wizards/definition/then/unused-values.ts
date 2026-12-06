import type { Translator } from '../../../../../i18n';
import type { DefinitionSpec, ThenSpec } from '../../../../../authoring/templates/definition-source';

/**
 * The values a Then's step gives that its code never receives: a check that leaves its body to write receives them
 * there, an absence or a refusal receives none, nor a message checked for its appearing alone, and the step then
 * promises what the check ignores. An absence read by `.holdsIn` is no such absence: its callback reads what is not
 * there, and receives the values to tell it by. A key of the browser is the exception, absent as a whole.
 */
export function unusedValuesWarnings(spec: DefinitionSpec, translate: Translator): string[] {
  if (spec.keyword !== 'Then') return [];
  const then = spec as ThenSpec;
  const checks: readonly ReadCheck[] = [then, ...(then.alsoChecks ?? [])];
  const received = then.operation === 'Result' || (then.operation !== 'AccessDenied' && checks.some(receivesValues));
  const ignored = then.slots.filter((slot) => slot.type !== 'actor').map((slot) => `{${slot.name}}`);
  if (received || ignored.length === 0) return [];
  return [translate('editor.wizard.definition.unusedValues', { values: ignored.join(', ') })];
}

type ReadCheck = Pick<ThenSpec, 'operation' | 'absent' | 'callback' | 'heldIn'>;

function receivesValues(check: ReadCheck): boolean {
  return check.callback ?? (check.absent !== true || (check.operation === 'holdsIn' && check.heldIn !== 'key'));
}
