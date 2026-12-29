import type { AbsenceBudget, ThenOperation } from './definition-source';

/** The combinator a check writes to say when it is read, none for a presence read once. */
export function writtenCombinatorOf(check: { readonly operation: ThenOperation; readonly absent?: boolean; readonly budget?: AbsenceBudget }): AbsenceBudget | undefined {
  const { operation, absent, budget } = check;
  const waits = budget === 'within' || budget === 'throughout';
  // `.holdsIn` reads once without a combinator, and so does a presence; an absence read once writes `immediately()`.
  if (operation === 'holdsIn') return waits && (absent === true || budget === 'within') ? budget : undefined;
  if (absent === true) return waits ? budget : 'immediately';
  if (operation === 'shown') return waits ? budget : undefined;
  return budget === 'within' ? budget : undefined;
}
