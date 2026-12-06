import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { LeftToWrite } from '../../../analysis/checks/left-to-write';
import type { EditorProject } from '../workspace/editor-project';
import type { ReadComposedStep } from './composed-steps';
import { lineRange, uriOf } from '../workspace/locations';
import type { ComposedTask } from '../protocol';

/** What the definitions of the scenario's own steps leave empty: an answer or a row has its assistant, a body or the use case a Result reads is code to write in place. */
export function composedTasks(project: EditorProject, steps: readonly ReadComposedStep[], translate: Translator): ComposedTask[] {
  return steps.flatMap(({ view, declaration }, index) => {
    if (view.fromBackground || declaration === undefined) return [];
    const uri = uriOf(path.join(project.root, declaration.file));
    return (declaration.leftToWrite ?? []).map((left) => {
      const text = taskText(left, view.keyword, translate);
      return { step: index, text, command: commandOf(left, uri, text) };
    });
  });
}

function taskText(left: LeftToWrite, keyword: string, translate: Translator): string {
  if (left.kind === 'answer') return translate('editor.composer.task.answer', { target: left.target });
  if (left.kind === 'row') return translate('editor.composer.task.row', { target: left.target });
  if (left.kind === 'useCase') return translate('editor.composer.task.useCase');
  if (left.kind === 'result') return translate('editor.composer.task.result', { target: left.target });
  return translate(keyword === 'Then' ? 'editor.composer.task.check' : 'editor.composer.task.setUp', { target: left.target });
}

/** An answer or a row has its assistant. Anywhere else the cursor goes inside the empty braces or brackets. */
function commandOf(left: LeftToWrite, uri: string, title: string): ComposedTask['command'] {
  const { line, character } = left.start;
  if (left.kind === 'answer' || left.kind === 'row') return { title, command: 'semanticCucumber.startWizard', arguments: [{ kind: 'content', at: { uri, range: lineRange(line, character) } }] };
  return { title, command: 'semanticCucumber.reveal', arguments: [{ location: { uri, range: lineRange(line, character + 1) } }] };
}
