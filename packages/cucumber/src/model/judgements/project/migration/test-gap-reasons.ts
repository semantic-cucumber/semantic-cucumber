import type { INCOMPLETENESS_FAMILIES, IncompletenessKind } from './incomplete-scenarios';

type ScenarioGap = Exclude<(typeof INCOMPLETENESS_FAMILIES)['testGaps'][number], 'unassertedEffect'>;

export interface TestGapReason {
  readonly kind: TestGapReasonKind;
  readonly count: number;
}

/** From the gravest: what nobody checks, what nobody prepared, then what the scenario prepared for nothing. */
const RANKS: Readonly<Record<'holes' | ScenarioGap, number>> = { holes: 1, unmockedQuery: 2, missedOutage: 3, uncalledMock: 4, earlyEmptiness: 5 };

export type TestGapReasonKind = keyof typeof RANKS;

const REASONS = (Object.keys(RANKS) as TestGapReasonKind[]).sort((one, other) => RANKS[one] - RANKS[other]);

/** Never added up: the holes are effects of a use case, the others scenarios. */
export function testGapReasonsOf(holes: readonly { readonly gaps: readonly unknown[] }[], counts: Readonly<Partial<Record<IncompletenessKind, number>>> | undefined): TestGapReason[] {
  const effects = holes.reduce((sum, each) => sum + each.gaps.length, 0);
  return REASONS.map((kind) => ({ kind, count: kind === 'holes' ? effects : (counts?.[kind] ?? 0) })).filter(({ count }) => count > 0);
}

export function isTestGapReason(kind: string): kind is TestGapReasonKind {
  return (REASONS as readonly string[]).includes(kind);
}
