import type { ActionDeclaration, TriggerWritten } from '../../analysis/declarations/actions';

/** The trigger of a use case a scenario plays; `way` when only the replay with that way of doing plays it. */
export interface TriggerChoice {
  readonly action: string;
  readonly trigger: string;
  readonly way?: string;
}

/** A value of the Gherkin a step passes to `.by`, which the use case has no trigger for. */
export interface TriggerRefusal {
  readonly line: number;
  readonly useCase: string;
  readonly written: string;
  readonly triggers: readonly string[];
}

export interface WrittenTriggers {
  readonly performsTrigger?: TriggerWritten;
  readonly wayTriggers?: Readonly<Record<string, TriggerWritten>>;
}

/**
 * The triggers one step plays, its default body and each way of doing, read from what it writes: a name in plain,
 * or the value the Gherkin gives a placeholder. What the analysis cannot read is `check`'s to refuse, not guessed.
 */
export function triggerChoicesOf(
  useCase: ActionDeclaration,
  written: WrittenTriggers,
  valueOf: (placeholder: string) => string | undefined,
  line: number,
): { readonly choices: TriggerChoice[]; readonly refusal?: TriggerRefusal } {
  const triggers = (useCase.triggers ?? []).map((trigger) => trigger.name);
  const choices: TriggerChoice[] = [];
  let refusal: TriggerRefusal | undefined;
  const plays = [
    { way: undefined, trigger: written.performsTrigger },
    ...Object.entries(written.wayTriggers ?? {}).map(([way, trigger]) => ({ way, trigger })),
  ];
  for (const { way, trigger } of plays) {
    const name = trigger?.kind === 'named' ? trigger.name : trigger?.kind === 'placeholder' ? valueOf(trigger.name) : undefined;
    if (name === undefined) continue;
    if (triggers.includes(name)) choices.push({ action: useCase.description, trigger: name, ...(way === undefined ? {} : { way }) });
    else if (trigger?.kind === 'placeholder') refusal ??= { line, useCase: useCase.name, written: name, triggers };
  }
  return { choices, ...(refusal === undefined ? {} : { refusal }) };
}
