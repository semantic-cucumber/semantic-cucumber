import type { SuitePlayed } from '../../../../../configuration/project/run-filter';
import { unprovenStandingOf } from '../../../../../model/judgements/project/cases/unproven-standing';
import type { CaseProof } from '../../../../../model/judgements/project/cases/case-proof';
import { listed, type CatalogText } from '../../../../../support/view-text';

/** Where a case written but not proven stands: played and failed, or not played, through a way or on the stack of the run. */
export type WrittenUnproven = { readonly status: 'failed' } | { readonly status: 'notPlayed'; readonly ways?: readonly string[]; readonly stack?: string };

/** The stacks a case not played is said left out by: none after a run of a part chosen by hand, which left it out itself. */
export function stacksLeavingOutOf(execution: { readonly stacks?: readonly string[]; readonly suitePlayed?: SuitePlayed } | null | undefined): readonly string[] | undefined {
  return execution?.suitePlayed === 'part' ? undefined : execution?.stacks;
}

export function writtenUnprovenOf(
  entry: { readonly proof?: CaseProof | undefined; readonly notPlayedThrough?: readonly string[] | undefined },
  stacks: readonly string[] | undefined,
): WrittenUnproven {
  const unproven = unprovenStandingOf(entry);
  if (unproven.standing === 'failed') return { status: 'failed' };
  if (unproven.standing === 'notPlayedThrough') return { status: 'notPlayed', ways: unproven.ways };
  const stack = stacks?.[0];
  return stack ? { status: 'notPlayed', stack: stack.split(',').join(' + ') } : { status: 'notPlayed' };
}

/** What the sheet of the use case and the grid of its domain say of it, so that it is never told two ways. */
export function writtenUnprovenSaid(unproven: WrittenUnproven): { readonly text: CatalogText; readonly hint: CatalogText } {
  if (unproven.status === 'failed') return { text: { key: 'case.writtenFailed' }, hint: { key: 'case.writtenUnprovenHint' } };
  if (unproven.ways !== undefined) return { text: { key: 'case.writtenNotPlayedThrough', params: { ways: listed(unproven.ways, 'and') } }, hint: { key: 'case.writtenNotPlayedThroughHint' } };
  const text: CatalogText = unproven.stack !== undefined ? { key: 'case.writtenNotPlayed', params: { stack: unproven.stack } } : { key: 'case.writtenNotPlayedHere' };
  return { text, hint: { key: 'case.writtenUnprovenHint' } };
}
