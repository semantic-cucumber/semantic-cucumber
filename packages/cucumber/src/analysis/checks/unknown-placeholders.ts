import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import { writtenNameOf } from '../../vocabulary/steps/convention';
import { parsePhrase, PhraseError, unknownSlots } from '../../vocabulary/steps/phrase';
import { BUILT_IN_SLOT_TYPE_NAMES } from '../../vocabulary/slots/built-in-slot-types';
import { CUCUMBER_BUILT_IN_TYPES, LIBRARY_SLOT_TYPES } from '../../vocabulary/slots/slot-types';
import type { KnownSlotType, UnknownSlot } from '../../vocabulary/slots/unknown-slot-types';
import type { StepDeclaration } from '../declarations/step-declarations';
import type { ParameterTypeDeclaration } from '../../vocabulary/steps/suite-definitions';

const KEYWORD_OF: Readonly<Record<NarrativeRole, string>> = { context: 'Given', action: 'When', outcome: 'Then' };

export interface PlaceholderProblems {
  /** Every placeholder no type covers: the list the run refuses before its first scenario. */
  readonly unknown: readonly UnknownSlot[];
  /** Phrases the grammar refuses (`{}`, a name used twice…), where they are written. */
  readonly malformed: readonly string[];
  readonly known: readonly KnownSlotType[];
}

/**
 * The run's refusal, without running: the semantic phrases whose placeholders
 * name no type, read against the types the analysis sees — Cucumber's, the library's, the suite's
 * `defineParameterType` and the actors of `initSemantics`.
 */
export function placeholderProblems(
  declarations: readonly StepDeclaration[],
  parameterTypes: readonly ParameterTypeDeclaration[],
  actorTypes: readonly string[],
): PlaceholderProblems {
  const known: KnownSlotType[] = [
    ...CUCUMBER_BUILT_IN_TYPES.map((name) => ({ name, origin: 'built in' as const })),
    ...[...LIBRARY_SLOT_TYPES, ...BUILT_IN_SLOT_TYPE_NAMES].map((name) => ({ name, origin: 'built in' as const })),
    ...actorTypes.map((name) => ({ name, origin: 'declared in initSemantics' as const })),
    ...parameterTypes.map(({ name }) => ({ name, origin: 'declared by defineParameterType' as const })),
  ];
  const names = new Set(known.map((type) => type.name));

  const unknown: UnknownSlot[] = [];
  const malformed: string[] = [];
  for (const declaration of declarations) {
    if (declaration.operation === undefined || typeof declaration.pattern !== 'string') continue;
    const location = `${declaration.file}:${declaration.line}`;
    try {
      const phrase = parsePhrase(declaration.pattern);
      for (const slot of unknownSlots(phrase, (name) => (names.has(name) ? ['.*'] : undefined))) {
        unknown.push({ slot, phrase: phrase.source, operation: `${KEYWORD_OF[declaration.role]}.${writtenNameOf(declaration.operation)}`, location });
      }
    } catch (error) {
      if (!(error instanceof PhraseError)) throw error;
      malformed.push(`${error.message}\n  ${location}`);
    }
  }
  return { unknown, malformed, known };
}
