import path from 'node:path';
import type { Translator } from '../../../../../i18n';
import type { EditorProject } from '../../../workspace/editor-project';
import { withExampleValues } from '../../../../../vocabulary/scenario-identity';
import type { DefinitionSpec } from '../../../../../authoring/templates/definition-source';
import type { DefinitionContext } from '../definition-context';

/**
 * The rows of an outline no definition reads once this one is written. Its phrase is drawn from one row: a column that
 * holds a number there and a word on another gives a phrase the engine finds no step for on that other row. A row a
 * definition of the project already reads is not missed, unless that definition is the one being migrated.
 */
export function unreadRowsWarnings(project: EditorProject, context: DefinitionContext, shaped: { readonly spec: DefinitionSpec; readonly rewrittenStep?: string }, translate: Translator): string[] {
  const { outline } = context;
  if (outline === undefined) return [];
  const written = shaped.rewrittenStep ?? outline.written;
  const others = outline.rows.filter((row) => row !== outline.row).map((row) => withExampleValues(written, row));
  const unread = others.filter((played) => !project.reads(played, shaped.spec.pattern) && !readElsewhere(project, context, played));
  return unread.length === 0 ? [] : [translate('editor.wizard.definition.outline.unread', { count: unread.length, others: others.length, example: unread[0]! })];
}

/** Read by a definition that stays: any of the project, but the plain one being migrated. */
function readElsewhere(project: EditorProject, { migrating }: DefinitionContext, played: string): boolean {
  return project.matchesOf(played).some(({ declaration }) => migrating === undefined || path.join(project.root, declaration.file) !== migrating.file || declaration.line - 1 !== migrating.line);
}
