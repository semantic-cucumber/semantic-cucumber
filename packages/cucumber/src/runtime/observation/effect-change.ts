import { KeptNow } from '@semantic-cucumber/system/internal';
import type { EffectChange } from '../../model/facts/run/execution';
import { isDeparture } from '../fact-checks/screen-occurrences';

/**
 * A fingerprint hole: a watched slice moved, seen only through its scalar count.
 * No rows were diffed — the net count is all that can be said without lying, and
 * it is what saves a removal from reading as the empty « 0 entries » of its now
 * empty slice. `rows` is the current content, held only when it carries the effect.
 */
function isFingerprintHole(delta: unknown): delta is { countChange: number; rows: readonly unknown[] } {
  return (
    typeof delta === 'object' &&
    delta !== null &&
    typeof (delta as { countChange?: unknown }).countChange === 'number' &&
    Array.isArray((delta as { rows?: unknown }).rows)
  );
}

/** The entries a fingerprint hole or a value kept now carries, to sample; `undefined` for any other delta. */
export function carriedEntriesOf(delta: unknown): readonly unknown[] | undefined {
  if (isFingerprintHole(delta)) return delta.rows;
  if (!(delta instanceof KeptNow)) return undefined;
  if (delta.value === undefined) return [];
  return Array.isArray(delta.value) ? delta.value : [delta.value];
}

/** Without knowing the system's shape. */
export function changeOf(delta: unknown): EffectChange {
  if (delta instanceof KeptNow) return keptNowChange(delta.value);
  if (isFingerprintHole(delta)) {
    return delta.countChange === 0 ? { kind: 'contentChanged' } : { kind: 'countChange', delta: delta.countChange };
  }

  // Both are lists of occurrences: counted as entries, a line gone would read as a line come.
  if (isDeparture(delta)) return { kind: 'state', created: 0, updated: 0, removed: delta.length };
  if (Array.isArray(delta)) return { kind: 'entries', count: delta.length };

  if (typeof delta === 'object' && delta !== null) {
    const { created, updated, removed } = delta as {
      created?: unknown[];
      updated?: unknown[];
      removed?: unknown[];
    };
    const state = { created: created?.length ?? 0, updated: updated?.length ?? 0, removed: removed?.length ?? 0 };
    if (state.created + state.updated + state.removed > 0) return { kind: 'state', ...state };
  }

  return { kind: 'moved' };
}

function keptNowChange(value: unknown): EffectChange {
  if (value === undefined) return { kind: 'noLongerKept' };
  return Array.isArray(value) ? { kind: 'keptNow', count: value.length } : { kind: 'keptNow' };
}
