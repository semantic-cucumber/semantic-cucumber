import type { MessageKey, Translate } from '../../i18n';
import type { StepOccurrence } from '../sources/feature-corpus';
import type { StepMatcher } from '../phrases/matcher';
import type { StepDeclaration } from './step-declarations';

/** A `.forLegacyScenarios` body no scenario plays any more: every scenario using its phrase is semantic. */
export interface UnusedLegacyBody {
  readonly source: string;
  readonly file: string;
  readonly line: number;
}

/** The scenarios with a step no semantic phrase plays: there, a `.forLegacyScenarios` body plays instead. */
export function scenariosWithPlainSteps(
  occurrences: readonly StepOccurrence[],
  declarations: readonly Pick<StepDeclaration, 'operation' | 'pattern'>[],
  matcher: StepMatcher,
): Set<string> {
  const semantic = declarations.filter((declaration) => declaration.operation !== undefined && !(declaration.pattern instanceof RegExp));
  const plain = new Set<string>();
  for (const occurrence of occurrences) {
    if (!semantic.some((declaration) => matcher.matches(occurrence.text, declaration.pattern))) plain.add(occurrence.key);
  }
  return plain;
}

/** The migration of a shared phrase is over when its former body serves no scenario: it can be removed. */
export function unusedLegacyBodies(
  declarations: readonly StepDeclaration[],
  occurrences: readonly StepOccurrence[],
  matcher: StepMatcher,
): UnusedLegacyBody[] {
  const plain = scenariosWithPlainSteps(occurrences, declarations, matcher);
  return declarations
    .filter((declaration) => declaration.legacy !== undefined)
    .filter((declaration) => !occurrences.some((occurrence) => plain.has(occurrence.key) && matcher.matches(occurrence.text, declaration.pattern)))
    .map(({ source, file, line }) => ({ source, file, line }));
}

export function describeUnusedLegacyBodies(unused: readonly UnusedLegacyBody[], translate: Translate<MessageKey>): string[] {
  if (unused.length === 0) return [];
  return [
    translate('legacyBody.unused', { count: unused.length }),
    ...unused.map((body) => `  ${body.file}:${body.line}  ${body.source}`),
    translate('legacyBody.remedy'),
  ];
}
