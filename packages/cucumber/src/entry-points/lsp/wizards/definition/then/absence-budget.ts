import type { Translator } from '../../../../../i18n';
import type { AbsenceBudget, FactCheck } from '../../../../../authoring/templates/definition-source';
import type { AskedStep } from '../../wizard-walk';

export const DURATION = /^\d+(\.\d+)?(ms|s|m)$/;

/** What an absence is about, in the words its answers use. */
export type AbsenceSubject = 'message' | 'element' | 'stays' | 'call' | 'sent' | 'data';

export function absenceSubjectOf(operation: FactCheck, reading: string | undefined, onScreen: boolean): AbsenceSubject {
  if (onScreen && operation === 'disappears') return 'stays';
  if (onScreen) return reading === 'message' ? 'message' : 'element';
  if (operation === 'requested') return 'call';
  return operation === 'sent' ? 'sent' : 'data';
}

/**
 * When an absence is read, asked as a safety margin: waited for a while if so, read once at the end of the action if not.
 * The answer suggested first is the one the subject calls for.
 */
export function budgetAsked(ask: (step: AskedStep) => string, suffix: string, subject: AbsenceSubject, translate: Translator): { readonly budget: AbsenceBudget; readonly duration?: string } {
  const watched = { id: 'throughout', label: translate('editor.wizard.definition.budget.later'), description: translate(`editor.wizard.definition.budget.later.${subject}`), detail: 'throughout(…)', tags: [] };
  const once = { id: 'immediately', label: translate('editor.wizard.definition.budget.atEnd'), description: translate(`editor.wizard.definition.budget.atEnd.${subject}`), detail: 'immediately()', tags: [] };
  // What a screen, a bus, a push or a call of the browser shows may come late; a row is written before the action answers.
  const late = subject !== 'data';
  const budget = ask({
    kind: 'choice',
    id: `budget${suffix}`,
    label: translate('editor.wizard.definition.budget.label'),
    question: translate('editor.wizard.definition.budget.question'),
    sections: [{ options: late ? [{ ...watched, suggested: true as const }, once] : [{ ...once, suggested: true as const }, watched] }],
    pinned: [],
    filters: [],
    recall: (_told, answer) => (answer === 'immediately' ? translate('editor.wizard.definition.budget.recall.atEnd') : ''),
  }) as AbsenceBudget;
  if (budget === 'immediately') return { budget };
  const duration = ask({
    kind: 'text',
    id: `duration${suffix}`,
    label: translate('editor.wizard.definition.duration.label'),
    question: translate('editor.wizard.definition.duration.question'),
    hint: translate('editor.wizard.definition.duration.hint'),
    value: '3s',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.duration.recall', { duration: told.trim() }),
  }).trim();
  return { budget, duration };
}

/** How long what was shown may take to go away: the screen is read again until it is gone, at most this long. */
export function goneWithinAsked(ask: (step: AskedStep) => string, suffix: string, translate: Translator): string {
  return ask({
    kind: 'text',
    id: `goneWithin${suffix}`,
    label: translate('editor.wizard.definition.goneWithin.label'),
    question: translate('editor.wizard.definition.goneWithin.question'),
    hint: translate('editor.wizard.definition.goneWithin.hint'),
    value: '5s',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.goneWithin.recall', { duration: told.trim() }),
  }).trim();
}
