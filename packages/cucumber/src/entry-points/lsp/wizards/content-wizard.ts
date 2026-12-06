import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { LeftToWrite } from '../../../analysis/checks/left-to-write';
import { phraseSlots } from '../../../analysis/phrases/matcher';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import { KEYWORD_OF } from '../../../vocabulary/steps/narrative-role';
import type { EditorProject } from '../workspace/editor-project';
import { lineRange, uriOf } from '../workspace/locations';
import type { Location, WizardResult } from '../protocol';
import { contentCheck, contentStep } from './content-step';
import { walkUntilPending, type Wizard } from './wizard-walk';

/** An answer or a row: what an assistant writes as code. */
export interface ContentLeft extends LeftToWrite {
  readonly kind: 'answer' | 'row';
}

/** The answer or the row a definition left empty at this place of its file, with the definition. */
export function contentLeftAt(project: EditorProject, at: Location): { readonly declaration: StepDeclaration; readonly left: ContentLeft } | undefined {
  const { line, character } = at.range.start;
  for (const declaration of project.declarations) {
    if (uriOf(path.join(project.root, declaration.file)) !== at.uri) continue;
    const left = declaration.leftToWrite?.find((place): place is ContentLeft => (place.kind === 'answer' || place.kind === 'row') && encloses(place, line, character));
    if (left !== undefined) return { declaration, left };
  }
  return undefined;
}

/** What a definition left empty — an API's answer, a row — asked on its own, then written in its place. */
export function contentWizard(project: EditorProject, declaration: StepDeclaration, left: ContentLeft, uri: string, text: string, translate: Translator): Wizard {
  const kind = left.kind;
  const values = typeof declaration.pattern === 'string' ? phraseSlots(declaration.pattern).map((slot) => ({ name: slot.name })) : [];
  return {
    title: translate('editor.wizard.content.title'),
    subject: `${KEYWORD_OF[declaration.role]} ${declaration.source}`,
    check: (_step, value) => contentCheck(kind, value, true, translate),
    walk: (answers) =>
      walkUntilPending(answers, (ask) => {
        const written = ask(
          contentStep(kind, { id: 'content', target: left.target, values, later: false, recall: (told) => translate(`editor.wizard.content.${kind}.recall`, { content: told }) }, translate),
        ).trim();
        const file = path.relative(project.displayRoot, path.join(project.root, declaration.file));
        return { summary: [translate(`editor.wizard.content.${kind}.summary`, { target: left.target, file })], result: contentEdit(uri, text, left, written) };
      }),
  };
}

/** The code typed goes where the braces were, each of its lines after the first indented as the line it goes on. */
function contentEdit(uri: string, text: string, left: ContentLeft, written: string): WizardResult {
  const indent = /^\s*/.exec(text.split('\n')[left.start.line] ?? '')?.[0] ?? '';
  const newText = written.split('\n').join(`\n${indent}`);
  return {
    edit: { changes: { [uri]: [{ range: { start: left.start, end: left.end }, newText }] } },
    reveal: { uri, range: lineRange(left.start.line, left.start.character) },
  };
}

function encloses(place: LeftToWrite, line: number, character: number): boolean {
  const after = line > place.start.line || (line === place.start.line && character >= place.start.character);
  const before = line < place.end.line || (line === place.end.line && character <= place.end.character);
  return after && before;
}
