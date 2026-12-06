import type { ContextOutcome, Right, UnprovenReason } from '../../../../../model/judgements/project/model';
import { listed, type CatalogText, type ViewText } from '../../../../../support/view-text';

/** How a right reads on the matrix: a refusal tells authentication from authorization. */
export type RightMark = 'allowed' | 'unauthenticated' | 'forbidden' | 'possibleLeak' | 'neutralised' | 'unmeasured' | 'inconclusive' | 'unknown';

const MARK_GLYPHS: Readonly<Record<RightMark, string>> = {
  allowed: '✓',
  unauthenticated: '🔑',
  forbidden: '🔒',
  possibleLeak: '🔓',
  neutralised: '⊘',
  unmeasured: '?',
  inconclusive: '◐',
  unknown: '–',
};

type Judged = Pick<Right | ContextOutcome, 'grant' | 'reason'> & { readonly expected?: Pick<Right | ContextOutcome, 'grant' | 'reason'> };

/** An actor no scenario plays on the action has no right: unknown. A right not proven bears the mark it expects. */
export function rightMark(right: Judged | undefined): RightMark {
  if (right === undefined) return 'unknown';
  if (right.grant === 'unproven') return rightMark(right.expected);
  if (right.grant !== 'refused') return right.grant;
  return right.reason === 'auth' ? 'unauthenticated' : 'forbidden';
}

export function markGlyph(mark: RightMark): string {
  return MARK_GLYPHS[mark];
}

/** What refused an authorization, when the context names it; an authentication refusal needs no more words. */
export function refusalCauseKey(right: Judged): 'rights.cause.role' | 'rights.cause.scope' | null {
  if (right.grant === 'unproven') return right.expected === undefined ? null : refusalCauseKey(right.expected);
  if (right.grant !== 'refused') return null;
  if (right.reason === 'role') return 'rights.cause.role';
  return right.reason === 'scope' ? 'rights.cause.scope' : null;
}

export function unprovenSaidOf(right: (Judged & { readonly unproven?: UnprovenReason; readonly notPlayedThrough?: readonly string[] }) | undefined, grant?: ViewText): CatalogText | undefined {
  if (right?.grant !== 'unproven' || right.unproven === undefined) return undefined;
  const ways = right.unproven === 'notPlayedThrough' ? { ways: listed(right.notPlayedThrough ?? [], 'and') } : {};
  return { key: `rights.unproven.${right.unproven}`, params: { grant: grant ?? { key: `grant.${rightMark(right.expected)}` }, ...ways } } as CatalogText;
}
