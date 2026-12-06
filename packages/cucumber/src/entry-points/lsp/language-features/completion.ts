import type { MessageKey, Translate } from '../../../i18n';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import { KEYWORD_OF } from '../../../vocabulary/steps/narrative-role';
import { writtenNameOf } from '../../../vocabulary/steps/convention';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { lineRange } from '../workspace/locations';
import { referencesOf } from '../workspace/touched-systems';
import type { Range } from '../protocol';

export interface StepCompletion {
  readonly label: string;
  readonly kind: 3 | 7;
  readonly detail: string;
  readonly labelDetails?: { readonly description: string };
  /** The system or use case first, so that a list sorted by it keeps each one's phrases together. */
  readonly sortText?: string;
  readonly insertTextFormat?: 2;
  readonly textEdit?: { readonly range: Range; readonly newText: string };
}

const ARTICLE_TYPED = /(?:^|\s)(?:a|an|the)\s$/i;

/** What an editor offers where a step is being typed: actor types after an article, else the keyword's phrases. */
export function completionsAt(
  project: EditorProject,
  steps: readonly ResolvedStep[],
  position: { readonly line: number; readonly character: number; readonly lineText: string },
  translate: Translate<MessageKey>,
): StepCompletion[] {
  const { line, character, lineText } = position;
  const step = steps.find((candidate) => candidate.line === line && character >= candidate.textStart);
  const typed = step === undefined ? '' : lineText.slice(step.textStart, character);
  if (step !== undefined && ARTICLE_TYPED.test(` ${typed}`)) {
    return project.actorTypes.map((type) => ({ label: type, kind: 7, detail: translate('editor.completion.actorType') }));
  }
  if (step === undefined || step.role === undefined) return [];
  const range = lineRange(line, step.textStart, character);
  return project.declarations
    .filter((declaration) => declaration.role === step.role)
    .map((declaration) => phraseItem(project, declaration, range));
}

function phraseItem(project: EditorProject, declaration: StepDeclaration, range: Range): StepCompletion {
  const label = typeof declaration.pattern === 'string' ? declaration.pattern : declaration.pattern.source;
  const keyword = KEYWORD_OF[declaration.role];
  const touched = touchedBy(project, declaration);
  return {
    label,
    kind: 3,
    detail: declaration.operation === undefined ? keyword : `${keyword}.${writtenNameOf(declaration.operation)}`,
    ...(touched === undefined ? {} : { labelDetails: { description: touched } }),
    sortText: `${touched ?? ''}\u0000${label}`,
    insertTextFormat: 2,
    textEdit: { range, newText: snippetOf(label) },
  };
}

/** What a phrase is about: the use case a When plays, else the first system it sets up or checks. */
function touchedBy(project: EditorProject, declaration: StepDeclaration): string | undefined {
  if (declaration.performs !== undefined) return project.action(declaration.performs)?.description;
  return referencesOf(declaration, project.systems).find((reference) => reference.system !== undefined)?.root;
}

// The ways to write an instant, offered as a choice: its name alone would not tell the author how.
const INSTANT_CHOICES = '8 days ago,in 2 hours,just now';

/** A phrase as a snippet: each placeholder a stop named after it, an instant a choice, the optional words left out. */
function snippetOf(phrase: string): string {
  let stop = 0;
  return phrase
    .replace(/\([^()]*\)/g, '')
    .replace(/\{(?:(\w+):)?(\w+)\}/g, (_whole, name: string | undefined, type: string) => (type === 'instant' ? `\${${++stop}|${INSTANT_CHOICES}|}` : `\${${++stop}:${name ?? type}}`))
    .replace(/\s{2,}/g, ' ')
    .trim();
}
