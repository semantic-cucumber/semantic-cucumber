import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { Wizard, WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { WizardPath } from './wizard-paths';

/** A question as the paths met it: what it asks, and what it offers each time. */
export interface QuestionMet {
  readonly id: string;
  readonly kind: WizardStep['kind'];
  readonly question: string;
  /** Under which answers it was asked, the first time. */
  readonly after: WizardAnswers;
  readonly options: readonly string[];
  readonly pinned: readonly string[];
}

/** The questions asked on the way of every path, each once per distinct wording and offer. */
export function questionsMet(wizard: Wizard, paths: readonly WizardPath[]): QuestionMet[] {
  const met = new Map<string, QuestionMet>();
  const prefixes = new Map<string, WizardAnswers>();
  for (const { answers } of paths) {
    for (let length = 0; length <= answers.length; length += 1) prefixes.set(JSON.stringify(answers.slice(0, length)), answers.slice(0, length));
  }
  for (const after of prefixes.values()) {
    let step: WizardStep | undefined;
    try {
      step = wizard.walk(after).current;
    } catch {
      continue;
    }
    if (step === undefined) continue;
    const options =
      step.kind === 'choice'
        ? step.sections.flatMap((section) => section.options.map((option) => option.id))
        : step.kind === 'checks'
          ? step.items.map((item) => item.id)
          : [];
    const pinned = step.kind === 'choice' ? step.pinned.map((option) => option.id) : [];
    const key = `${step.id}|${step.question}|${pinned.join(',')}|${options.length === 0}`;
    if (!met.has(key))
      met.set(key, {
        id: step.id,
        kind: step.kind,
        question: step.question,
        after,
        options,
        pinned,
      });
  }
  return [...met.values()];
}
