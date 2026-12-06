import type { MessageKey, Translate } from '../../i18n';
import { KEYWORD_OF, type NarrativeRole } from '../../vocabulary/steps/narrative-role';
import type { StepOccurrence } from '../sources/feature-corpus';
import { StepMatcher } from '../phrases/matcher';
import { articleHint, type ArticleHint } from './article-hint';
import type { StepDeclaration } from '../declarations/step-declarations';
import type { ParameterTypeDeclaration } from '../../vocabulary/steps/suite-definitions';

export interface RoleFinding {
  readonly source: string;
  readonly declared: NarrativeRole;
  readonly used: NarrativeRole;
  readonly declaredAt: string;
  readonly occurrences: readonly StepOccurrence[];
}

export interface Analysis {
  readonly findings: readonly RoleFinding[];
  readonly steps: number;
  readonly declarations: number;
  /** Outside this check's scope. */
  readonly unmatched: readonly UnmatchedStep[];
}

export interface UnmatchedStep {
  readonly occurrence: StepOccurrence;
  /** The types a declaration would need to cover it; empty when no declaration comes close. */
  readonly unknownTypes: readonly string[];
  /** The phrase it would match, had an actor placeholder taken the article the step writes. */
  readonly articleHint?: ArticleHint;
}

/** What the project defines, so the analysis compiles its phrases as Cucumber will. */
export interface ProjectTypes {
  readonly parameterTypes?: readonly ParameterTypeDeclaration[];
  readonly actorTypes?: readonly string[];
}

/**
 * A `Given` sentence written under `Then` replays a precondition instead of checking something, which Cucumber cannot
 * see. Uncovered steps are counted, never reported: an expression static analysis could not read must not become an
 * accusation.
 */
export function analyse(
  declarations: readonly StepDeclaration[],
  occurrences: readonly StepOccurrence[],
  types: ProjectTypes = {},
): Analysis {
  const { parameterTypes = [], actorTypes = [] } = types;
  const matcher = StepMatcher.shared(parameterTypes, actorTypes);
  const lenient = StepMatcher.shared(parameterTypes, actorTypes, 'lenient');
  const grouped = new Map<string, { declaration: StepDeclaration; used: NarrativeRole; where: StepOccurrence[] }>();
  const unmatched: UnmatchedStep[] = [];
  const phrases = declarations.flatMap((declaration) => (typeof declaration.pattern === 'string' ? [declaration.pattern] : []));

  for (const occurrence of occurrences) {
    if (occurrence.role === undefined) continue;

    const declaration = declarations.find((candidate) => matcher.matches(occurrence.text, candidate.pattern));
    if (declaration === undefined) {
      const close = declarations.find((candidate) => lenient.matches(occurrence.text, candidate.pattern));
      const hint = articleHint(occurrence.text, phrases, matcher);
      unmatched.push({
        occurrence,
        unknownTypes: close === undefined ? [] : matcher.unknownTypes(close.pattern),
        ...(hint === undefined ? {} : { articleHint: hint }),
      });
      continue;
    }

    if (declaration.role === occurrence.role) continue;

    const key = `${declaration.file}:${declaration.line}|${occurrence.role}`;
    const seen = grouped.get(key);
    if (seen === undefined) {
      grouped.set(key, { declaration, used: occurrence.role, where: [occurrence] });
    } else {
      seen.where.push(occurrence);
    }
  }

  const findings = [...grouped.values()]
    .map(({ declaration, used, where }) => ({
      source: declaration.source,
      declared: declaration.role,
      used,
      declaredAt: `${declaration.file}:${declaration.line}`,
      occurrences: where,
    }))
    .sort((a, b) => b.occurrences.length - a.occurrences.length);

  return { findings, steps: occurrences.length, declarations: declarations.length, unmatched };
}

export function describeFinding(finding: RoleFinding, translate: Translate<MessageKey>): string[] {
  const lines = [
    translate('console.quoted', { text: finding.source }),
    `  ${translate('analysis.declared', { keyword: KEYWORD_OF[finding.declared], location: finding.declaredAt })}`,
    `  ${translate('analysis.usedUnder', { keyword: KEYWORD_OF[finding.used] })}`,
  ];

  for (const where of finding.occurrences.slice(0, 3)) {
    lines.push(`    ${where.feature}:${where.line}  ${where.scenario}`);
  }

  const others = finding.occurrences.length - 3;
  if (others > 0) lines.push(`    ${translate('analysis.others', { count: others })}`);

  // The question its use raises, for this use: one text for a Given under Then explained every case.
  lines.push(`  ${translate(`analysis.why.${finding.used}` as MessageKey)}`);
  return lines;
}

const LISTED_UNMATCHED = 10;

/** One line per distinct phrase, with where it first appears and why nothing covers it. */
export function describeUnmatched(unmatched: readonly UnmatchedStep[], translate: Translate<MessageKey>): string[] {
  const byText = new Map<string, { first: UnmatchedStep; count: number }>();
  for (const step of unmatched) {
    const seen = byText.get(step.occurrence.text);
    if (seen === undefined) byText.set(step.occurrence.text, { first: step, count: 1 });
    else seen.count += 1;
  }

  const listed = [...byText.values()].slice(0, LISTED_UNMATCHED);
  // The place first, in a column: the steps' texts vary in length, their places hardly.
  const placeOf = (step: UnmatchedStep): string => `${step.occurrence.feature}:${step.occurrence.line}`;
  const width = Math.max(0, ...listed.map(({ first }) => placeOf(first).length));
  const lines = listed.map(({ first, count }) => {
    const { occurrence, unknownTypes, articleHint: hint } = first;
    // « No definition read » is what the title already says: only another reason is worth a word.
    const reason = hint !== undefined
      ? translate('check.articleHint', { placeholder: hint.placeholder, phrase: hint.phrase })
      : unknownTypes.length > 0
        ? translate('check.unknownType', { types: unknownTypes.map((name) => `{${name}}`).join(', ') })
        : undefined;
    const repeated = count > 1 ? `  ×${count}` : '';

    return `${placeOf(first).padEnd(width)}   ${occurrence.text}${repeated}${reason === undefined ? '' : `  — ${reason}`}`;
  });

  const others = byText.size - LISTED_UNMATCHED;
  if (others > 0) lines.push(translate('analysis.others', { count: others }));

  return lines;
}
