import { backfillStatusOf, type BackfillShown, type BackfillStatus, type RunWords } from '../console/run-console-view';

/** The offer to rebuild a project's past, as its home follows the rebuilding the server goes through. */
export interface BackfillState {
  readonly disabled: boolean;
  readonly following: boolean;
  readonly said: Exclude<BackfillShown, { readonly kind: 'done' | 'idle' }> | null;
  readonly goHidden: boolean;
  readonly running: boolean;
  readonly failed: boolean;
  readonly reload: boolean;
}

export type BackfillEvent = { readonly kind: 'ask' } | { readonly kind: 'status'; readonly status: BackfillStatus };

export const BACKFILL_OFFERED: BackfillState = { disabled: false, following: false, said: null, goHidden: false, running: false, failed: false, reload: false };

export function backfillAfter(state: BackfillState, event: BackfillEvent, words: RunWords): BackfillState {
  if (event.kind === 'ask') return { ...state, disabled: true };
  const shown = backfillStatusOf(event.status, words);
  if (shown.kind === 'running') return { ...state, following: true, goHidden: true, running: true, said: shown };
  if (shown.kind === 'failed') return { ...state, following: false, goHidden: true, running: false, failed: true, said: shown };
  // Done, the page comes back with the past drawn; idle, there is nothing left to follow.
  return { ...state, following: false, reload: shown.kind === 'done' };
}
