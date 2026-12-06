import type { ActionDeclaration, TriggerWritten } from '../../analysis/declarations/actions';
import { phraseSlots } from '../../analysis/phrases/matcher';
import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { ScenarioModel } from '../scenario-model';

/** A step that plays a use case of several triggers without saying which one the analysis can read. */
export interface TriggerProblem {
  readonly file: string;
  readonly line: number;
  readonly useCase: string;
  readonly cause: 'missing' | 'unread' | 'unknown';
  readonly written?: string;
  readonly triggers: readonly string[];
}

/** The steps that play a use case of several triggers without naming one, by what cannot be read, or by an unknown name. */
export function declaredTriggerProblems(declarations: readonly StepDeclaration[], useCases: readonly ActionDeclaration[]): TriggerProblem[] {
  const byName = new Map(useCases.map((useCase) => [useCase.name, useCase]));
  return declarations.flatMap((declaration) => {
    const useCase = declaration.performs === undefined ? undefined : byName.get(declaration.performs);
    if (useCase?.triggers === undefined) return [];
    const triggers = useCase.triggers.map((trigger) => trigger.name);
    const site = { file: declaration.file, line: declaration.line, useCase: useCase.name, triggers };
    const placeholders = typeof declaration.pattern === 'string' ? phraseSlots(declaration.pattern).map((slot) => slot.name) : [];
    const written = [
      { trigger: declaration.performsTrigger, line: declaration.line },
      ...Object.entries(declaration.wayTriggers ?? {}).map(([way, trigger]) => ({ trigger, line: declaration.wayLines?.[way] ?? declaration.line })),
    ];
    return written.flatMap(({ trigger, line }): TriggerProblem[] => {
      if (trigger === undefined) return [{ ...site, cause: 'missing' }];
      const problem = problemOf(trigger, triggers, placeholders);
      return problem === undefined ? [] : [{ ...site, line, ...problem }];
    });
  });
}

/** The values the Gherkin gives `.by` that the use case has no trigger for, once per place. */
export function playedTriggerProblems(models: readonly ScenarioModel[]): TriggerProblem[] {
  const byPlace = new Map<string, TriggerProblem>();
  for (const { feature, triggerRefusal } of models) {
    if (triggerRefusal === undefined) continue;
    const place = `${feature}:${triggerRefusal.line}:${triggerRefusal.written}`;
    if (!byPlace.has(place)) byPlace.set(place, { file: feature, cause: 'unknown', ...triggerRefusal });
  }
  return [...byPlace.values()];
}

function problemOf(
  trigger: TriggerWritten,
  triggers: readonly string[],
  placeholders: readonly string[],
): Pick<TriggerProblem, 'cause' | 'written'> | undefined {
  if (trigger.kind === 'unread') return { cause: 'unread', written: trigger.expression };
  if (trigger.kind === 'placeholder') return placeholders.includes(trigger.name) ? undefined : { cause: 'unread', written: trigger.name };
  return triggers.includes(trigger.name) ? undefined : { cause: 'unknown', written: trigger.name };
}
