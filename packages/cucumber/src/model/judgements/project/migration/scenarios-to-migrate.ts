import { INCOMPLETENESS_FAMILIES, type Incompleteness, type IncompletenessKind } from './incomplete-scenarios';

export const TO_MIGRATE_REASONS = ['undefinedStep', 'classicStep', 'noUseCase', 'severalActs'] as const;
export type ToMigrateReason = (typeof TO_MIGRATE_REASONS)[number];

const KINDS_OF_REASON: Readonly<Record<ToMigrateReason, readonly IncompletenessKind[]>> = {
  undefinedStep: ['undefinedStep'],
  classicStep: ['classicGiven', 'classicThen'],
  noUseCase: ['noUseCase'],
  severalActs: ['severalActs'],
};

export interface ScenariosToMigrate {
  readonly count: number;
  readonly total: number;
  /** Each scenario under its first reason only: the reasons add up to the count. */
  readonly byReason: readonly { readonly reason: ToMigrateReason; readonly count: number }[];
}

/** The complement of the semantic gauge, the one number every screen says is left to migrate. */
export function scenariosToMigrate(incompleteness: Incompleteness): ScenariosToMigrate {
  const notSemantic: readonly IncompletenessKind[] = INCOMPLETENESS_FAMILIES.outOfCoverage;
  const reasons = incompleteness.scenarios.flatMap(({ problems }) => {
    const kinds = problems.map((problem) => problem.kind).filter((kind) => notSemantic.includes(kind));
    const reason = TO_MIGRATE_REASONS.find((each) => KINDS_OF_REASON[each].some((kind) => kinds.includes(kind)));
    return reason === undefined ? [] : [reason];
  });
  return {
    count: incompleteness.total - incompleteness.semantic,
    total: incompleteness.total,
    byReason: TO_MIGRATE_REASONS.map((reason) => ({ reason, count: reasons.filter((each) => each === reason).length })).filter(({ count }) => count > 0),
  };
}
