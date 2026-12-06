import type { ActionDeclaration } from '../../analysis/declarations/actions';
import type { UseCaseTagReading } from '../../vocabulary/use-case-tag';

export type UseCaseTagRefusalCause = 'missing' | 'conflict' | 'unknown' | 'ambiguous' | 'notTriggered';

/** Why a scenario of an event is attributed to no use case, and the names it could write instead. */
export interface UseCaseTagRefusal {
  readonly cause: UseCaseTagRefusalCause;
  /** The line of the tag, or of the scenario when it has none. */
  readonly line: number;
  readonly written: readonly string[];
  /** The use cases its event triggers; for an ambiguous name, its qualified forms. */
  readonly candidates: readonly string[];
}

export type EventUseCaseResolution = { readonly useCase: ActionDeclaration } | { readonly refusal: UseCaseTagRefusal };

/**
 * The use case a scenario of an event tests: the one its tag names, by its constant, qualified by its domain when two
 * domains hold that name. `sentEvent` is the event the When sends, unknown when it is sent by its address.
 */
export function resolveEventUseCase(
  tag: UseCaseTagReading | undefined,
  scenarioLine: number,
  sentEvent: string | undefined,
  useCases: readonly ActionDeclaration[],
  eventOf: (message: string) => string | undefined,
): EventUseCaseResolution {
  const triggers = (useCase: ActionDeclaration): boolean => useCase.message !== undefined && eventOf(useCase.message) === sentEvent;
  const candidates = sentEvent === undefined ? [] : useCases.filter(triggers).map((useCase) => shownName(useCase, useCases)).sort();
  const refusal = (cause: UseCaseTagRefusalCause, line: number, written: readonly string[], offered = candidates) => ({
    refusal: { cause, line, written, candidates: offered },
  });

  if (tag === undefined || tag.kind === 'none') return refusal('missing', scenarioLine, []);
  if (tag.kind === 'conflict') return refusal('conflict', tag.line, tag.names);

  const matches = useCases.filter((useCase) => isNamed(useCase, tag.name));
  if (matches.length === 0) return refusal('unknown', tag.line, [tag.name]);
  if (matches.length > 1) return refusal('ambiguous', tag.line, [tag.name], matches.map(qualifiedName).sort());
  const useCase = matches[0]!;
  if (sentEvent !== undefined && !triggers(useCase)) return refusal('notTriggered', tag.line, [tag.name]);
  return { useCase };
}

function isNamed(useCase: ActionDeclaration, written: string): boolean {
  const dot = written.lastIndexOf('.');
  if (dot === -1) return useCase.name === written;
  return useCase.domain === written.slice(0, dot) && useCase.name === written.slice(dot + 1);
}

function shownName(useCase: ActionDeclaration, useCases: readonly ActionDeclaration[]): string {
  const homonyms = useCases.filter((other) => other.name === useCase.name);
  return homonyms.length > 1 ? qualifiedName(useCase) : useCase.name;
}

function qualifiedName(useCase: ActionDeclaration): string {
  return useCase.domain === undefined ? useCase.name : `${useCase.domain}.${useCase.name}`;
}
