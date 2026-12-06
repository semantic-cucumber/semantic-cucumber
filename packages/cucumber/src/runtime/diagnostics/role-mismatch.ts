import type { MessageKey, Translate } from '../../i18n';
import { KEYWORD_OF, type NarrativeRole } from '../../vocabulary/steps/narrative-role';
import { stepPatternKey, type StepPattern } from '../../vocabulary/steps/step-pattern';
import type { StepUsage } from '../steps/usage-log';

export interface RoleMismatch {
  readonly pattern: StepPattern;
  readonly declared: NarrativeRole;
  readonly used: NarrativeRole;
  /** One example use, enough to go and look. */
  readonly scenario: string;
  readonly feature: string;
  readonly occurrences: number;
}

/**
 * A `Given` sentence written under `Then` replays a precondition instead of checking something, which Cucumber cannot
 * see since its keywords are aliases. Identical mismatches are grouped so a hundred repeats do not drown the rest.
 */
export function findRoleMismatches(usages: readonly StepUsage[]): RoleMismatch[] {
  const grouped = new Map<string, RoleMismatch>();

  for (const usage of usages) {
    if (usage.declared === usage.used) continue;

    const key = `${stepPatternKey(usage.pattern)}|${usage.declared}|${usage.used}`;
    const seen = grouped.get(key);

    grouped.set(
      key,
      seen === undefined
        ? {
            pattern: usage.pattern,
            declared: usage.declared,
            used: usage.used,
            scenario: usage.scenario,
            feature: usage.feature,
            occurrences: 1,
          }
        : { ...seen, occurrences: seen.occurrences + 1 },
    );
  }

  return [...grouped.values()].sort((a, b) => b.occurrences - a.occurrences);
}

function describePattern(pattern: StepPattern): string {
  return typeof pattern === 'string' ? pattern : String(pattern);
}

/** Without formatting or colour. */
export function describeMismatch(mismatch: RoleMismatch, translate: Translate<MessageKey>): string[] {
  const uses = mismatch.occurrences > 1 ? translate('diagnostics.uses', { count: mismatch.occurrences }) : '';

  return [
    `${translate('console.quoted', { text: describePattern(mismatch.pattern) })}${uses}`,
    `  ${translate('diagnostics.declaredUsed', { declared: KEYWORD_OF[mismatch.declared], used: KEYWORD_OF[mismatch.used] })}`,
    `  ${translate('diagnostics.where', { scenario: mismatch.scenario, feature: mismatch.feature })}`,
  ];
}
