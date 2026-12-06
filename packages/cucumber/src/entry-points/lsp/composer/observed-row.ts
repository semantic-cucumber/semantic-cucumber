import type { Translator } from '../../../i18n';
import type { ObservedComposedStep } from './composer-observation';
import type { ObservedColumn, ObservedRow } from '../wizards/definition/definition-context';
import { itemsPlacedOn } from './observed-call';
import { stepWords } from './observed-items';
import type { ComposedScenario } from '../protocol';
import type { ObservedScenario, RowTouch } from '../../../model/facts/run/observed-run';

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const EPOCH_MILLISECONDS = /^\d{13}$/;

/** The row the act changed that the author put on this step of the scenario, as the run observed it. */
export function observedRowOn(steps: readonly ObservedComposedStep[], observed: ObservedScenario, scenario: ComposedScenario, line: number, translate: Translator): ObservedRow | undefined {
  const step = steps.find((candidate) => candidate.line === line && !candidate.fromBackground);
  const placed = itemsPlacedOn(steps, observed, scenario, line, translate).find(({ item, touch }) => item.verb !== 'applyIn' && touch?.kind === 'row');
  if (step === undefined || placed?.touch?.kind !== 'row') return undefined;
  const touch = placed.touch;
  const key = Object.keys(touch.key ?? {});
  return {
    change: touch.change,
    table: touch.table,
    ...(key.length === 1 ? { key: key[0]! } : {}),
    ...(placed.item.system === undefined ? {} : { system: placed.item.system }),
    columns: rowColumns(touch, step.text),
  };
}

/**
 * The columns of a row a Then may check, the key first. Proposed: the key when the step writes it, then the columns
 * the act changed, or for a row created those the step writes. Never a timestamp, nor a key the step does not write:
 * the service made it, another run makes another one.
 */
export function rowColumns(touch: RowTouch, stepText: string): ObservedColumn[] {
  const words = stepWords(stepText);
  const keyColumns = Object.keys(touch.key ?? {});
  const before = touch.change === 'updated' ? (touch.before ?? {}) : undefined;
  const row = (touch.change === 'removed' ? touch.before : touch.after) ?? {};
  const columns = valuesOf(row).sort((left, right) => Number(!keyColumns.includes(left.column)) - Number(!keyColumns.includes(right.column)));
  return columns.map(({ column, value }) => {
    const previous = before === undefined || !(column in before) ? undefined : String(before[column]);
    const changed = previous !== undefined && previous !== value;
    const shown = { column, value, ...(changed ? { before: previous } : {}) };
    if (keyColumns.includes(column)) return words.includes(value) ? { ...shown, proposed: true } : { ...shown, proposed: false, reason: 'generated' as const };
    if (isTimestamp(value)) return { ...shown, proposed: false, reason: 'timestamp' as const };
    const proposed = touch.change === 'updated' ? changed : touch.change === 'created' && words.includes(value);
    return { ...shown, proposed };
  });
}

function valuesOf(row: NonNullable<RowTouch['after']>): { column: string; value: string }[] {
  return Object.entries(row)
    .filter(([, value]) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    .map(([column, value]) => ({ column, value: String(value) }));
}

function isTimestamp(value: string): boolean {
  return ISO_TIMESTAMP.test(value) || EPOCH_MILLISECONDS.test(value);
}
