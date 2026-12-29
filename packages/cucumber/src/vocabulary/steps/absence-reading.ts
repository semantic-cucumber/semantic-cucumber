import { blankTokens } from '../../support/text/source-tokens';

/**
 * A callback whose whole result is an absence: the first `should` of `(rows) => rows.where(…).should.beEmpty()` or of
 * `(kept) => kept.should.beAbsent()`, or a block that returns either. A callback that asserts anything else first
 * stays an assertion of presence: guessing the opposite of what a step checks is worse than not knowing.
 */
export function assertsAbsence(argumentsAfterPhrase: string): boolean {
  return ABSENCE_IN_CALLBACK.test(blankTokens(argumentsAfterPhrase));
}

export function callbackAssertsAbsence(callback: (...args: never[]) => unknown): boolean {
  return assertsAbsence(`, observed, ${Function.prototype.toString.call(callback)}`);
}

/** A regex alternation of the combinators that make a check wait, written between its target and its callbacks. */
export const WAITING_COMBINATORS = String.raw`within|throughout|once\s*\.\s*shown`;

const BUDGET_ARGUMENT = String.raw`(?:(?:${WAITING_COMBINATORS})\s*\([^)]*\)\s*,\s*)?`;
const FUNCTION_OPENING = String.raw`function\b[^(]*\([^)]*\)\s*\{\s*(?:return\s+)?`;
const ARROW_OPENING = String.raw`(?:\([^)]*\)|[\p{L}_$][\p{L}\p{N}_$]*)\s*=>\s*(?:\{\s*return\s+)?`;

const ABSENCE_IN_CALLBACK = new RegExp(
  String.raw`^\s*,\s*[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*\s*,\s*${BUDGET_ARGUMENT}(?:async\s+)?(?:${FUNCTION_OPENING}|${ARROW_OPENING})(?:(?!\.should\b)[^;])*\.should\s*\.\s*be(?:Empty|Absent)\s*\(`,
  'u',
);
