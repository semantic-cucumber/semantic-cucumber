import type { Translator } from '../../../../../i18n';
import type { AbsenceBudget } from '../../../../../authoring/templates/definition-source';
import type { AskedStep } from '../../wizard-walk';

const CONTENT = 'says';

type ContentWords = 'appears' | 'any' | 'says' | 'saysNot';
type ContentKey = ContentWords | `${ContentWords}.description` | 'says.recall' | 'saysNot.recall';

/**
 * Whether what a message says, or what another element shows, is checked too: the check of it is the author's to write,
 * in a callback; its appearing alone takes none, an absence of anything neither.
 */
export function contentAsked(ask: (step: AskedStep) => string, suffix: string, absent: boolean, message: boolean, translate: Translator): { readonly callback: boolean } {
  const plain = absent ? 'any' : 'appears';
  const words = (key: ContentKey) => translate(message ? `editor.wizard.definition.content.${key}` : `editor.wizard.definition.content.element.${key}`);
  const answer = ask({
    kind: 'choice',
    id: `content${suffix}`,
    label: translate('editor.wizard.definition.content.label'),
    question: translate('editor.wizard.definition.content.question'),
    sections: [
      {
        options: [
          { id: plain, label: words(plain), description: words(`${plain}.description`), tags: [] },
          { id: CONTENT, label: words(absent ? 'saysNot' : 'says'), description: words(absent ? 'saysNot.description' : 'says.description'), tags: [] },
        ],
      },
    ],
    pinned: [],
    filters: [],
    recall: (_told, chosen) => (chosen !== CONTENT ? '' : words(absent ? 'saysNot.recall' : 'says.recall')),
  });
  return { callback: answer === CONTENT };
}

/** How long a message may take to show up: read again until it does, at most this long, or once at the end of the When. */
export function appearingAsked(ask: (step: AskedStep) => string, suffix: string, translate: Translator): { readonly budget?: AbsenceBudget; readonly duration?: string } {
  const waited = ask({
    kind: 'choice',
    id: `appear${suffix}`,
    label: translate('editor.wizard.definition.appear.label'),
    question: translate('editor.wizard.definition.appear.question'),
    sections: [
      {
        options: [
          { id: 'within', label: translate('editor.wizard.definition.appear.within'), description: translate('editor.wizard.definition.appear.within.description'), detail: 'within(…)', tags: [], suggested: true },
          { id: 'immediately', label: translate('editor.wizard.definition.appear.atEnd'), description: translate('editor.wizard.definition.appear.atEnd.description'), tags: [] },
        ],
      },
    ],
    pinned: [],
    filters: [],
    recall: (_told, chosen) => (chosen === 'within' ? '' : translate('editor.wizard.definition.appear.recall.atEnd')),
  });
  if (waited !== 'within') return {};
  const duration = ask({
    kind: 'text',
    id: `appearWithin${suffix}`,
    label: translate('editor.wizard.definition.goneWithin.label'),
    question: translate('editor.wizard.definition.appearWithin.question'),
    hint: translate('editor.wizard.definition.appearWithin.hint'),
    value: '5s',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.appearWithin.recall', { duration: told.trim() }),
  }).trim();
  return { budget: 'within', duration };
}
