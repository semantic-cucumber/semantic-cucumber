import type { Translator } from '../../../i18n';
import type { AskedStep } from './wizard-walk';

/** A value of the phrase, with what the step wrote there when the walk starts from a step. */
export interface PhraseValue {
  readonly name: string;
  readonly written?: string;
}

export type ContentKind = 'answer' | 'row';

/** What an API answers, or the row a table gets, asked as code: the values of the phrase offered to insert. */
export function contentStep(
  kind: ContentKind,
  asked: { readonly id: string; readonly target: string; readonly values: readonly PhraseValue[]; readonly later: boolean; readonly recall: (told: string) => string; readonly whenEmpty?: string },
  translate: Translator,
): AskedStep {
  const { id, target, values, later, recall, whenEmpty } = asked;
  return {
    kind: 'text',
    id,
    label: translate(`editor.wizard.content.${kind}.label`),
    question: translate(`editor.wizard.content.${kind}.question`, { target: kind === 'row' ? (target.split('.').at(-1) ?? target) : target }),
    hint: translate(`editor.wizard.content.${kind}.hint`),
    example: translate(`editor.wizard.content.${kind}.example`),
    value: '',
    chips: values.length === 0 ? [] : [{ label: translate('editor.wizard.content.phrase'), chips: values.map((value) => ({ label: value.name, title: phraseValueTitle(value, translate) })) }],
    multiline: true,
    ...(later ? { later: translate('editor.wizard.content.later') } : {}),
    recall,
    ...(whenEmpty === undefined ? {} : { whenEmpty }),
  };
}

/** The name alone says little when the assistant named the value neutrally: what the step wrote says which one it is. */
function phraseValueTitle({ name, written }: PhraseValue, translate: Translator): string {
  return written === undefined ? translate('editor.wizard.content.phraseValue', { name }) : translate('editor.wizard.content.phraseValueWritten', { name, written });
}

/** An object or a list; nothing, when it may wait for later. */
export function contentCheck(kind: ContentKind, value: string, required: boolean, translate: Translator): { ok: boolean; message?: string } {
  const typed = value.trim();
  if (typed === '') return required ? { ok: false, message: translate('editor.wizard.content.required') } : { ok: true };
  return /^[[{][\s\S]*[\]}]$/.test(typed) ? { ok: true } : { ok: false, message: translate(`editor.wizard.content.${kind}.shape`) };
}
