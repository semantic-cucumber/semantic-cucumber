import path from 'node:path';
import type { Translator } from '../../../../i18n';
import { definitionStatementAt } from '../../../../authoring/source/definition-statements';
import { addImports, definitionSource, inLineEndingsOf, type DefinitionSpec } from '../../../../authoring/templates/definition-source';
import type { SourceStyle } from '../../../../authoring/source/source-style';
import { playedOf, type DefinitionContext, type Migrating, type Shaped } from './definition-context';
import type { EditorProject } from '../../workspace/editor-project';
import { uriOf } from '../../workspace/locations';
import type { AskedStep } from '../wizard-walk';
import type { FileWritten } from '../../workspace/workspace-edits';

export const SEMANTIC_PHRASE = 'semanticPhrase';

/**
 * What becomes of the plain definition a migrated step leaves: only the step used it, it is removed; other steps share
 * it and the semantic phrase reads them too, its body goes into `.forLegacyScenarios` (lib 053), in its place; the
 * phrase does not read them, the step gets a phrase of its own and the plain definition stays for the others.
 */
export type Migration =
  | { readonly kind: 'none' | 'replaces'; readonly shaped: Shaped }
  | { readonly kind: 'legacy'; readonly shaped: Shaped; readonly migrating: Migrating }
  | { readonly kind: 'rephrased'; readonly shaped: Shaped; readonly others: number };

export function migrationOf(
  ask: (step: AskedStep) => string,
  project: EditorProject,
  context: DefinitionContext,
  shaped: Shaped & { readonly spec: DefinitionSpec },
  reshape: (stepText: string) => Shaped,
  translate: Translator,
): Migration {
  const { migrating } = context;
  if (migrating === undefined) return { kind: 'none', shaped };
  if (migrating.otherSteps === 0) return { kind: 'replaces', shaped };
  const unread = migrating.others.find((text) => !project.reads(text, shaped.spec.pattern));
  if (unread === undefined) return { kind: 'legacy', shaped: { ...shaped, spec: { ...shaped.spec, legacyBody: migrating.body } }, migrating };
  // Rewritten already into a phrase the plain definition no longer reads: the step has a phrase of its own.
  if (shaped.rewrittenStep !== undefined && !project.reads(playedOf(context, shaped.rewrittenStep), migrating.pattern)) return { kind: 'rephrased', shaped, others: migrating.otherSteps };
  const phrase = ask({
    kind: 'text',
    id: SEMANTIC_PHRASE,
    label: translate('editor.wizard.definition.migration.phrase.label'),
    question: translate('editor.wizard.definition.migration.phrase.question'),
    hint: translate('editor.wizard.definition.migration.phrase.hint', { step: unread }),
    value: context.outline?.written ?? context.stepText,
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.actorStep.recall', { step: told.trim() }),
  }).trim();
  const rephrased = reshape(playedOf(context, phrase));
  return { kind: 'rephrased', shaped: { ...rephrased, rewrittenStep: rephrased.rewrittenStep ?? phrase }, others: migrating.otherSteps };
}

/** A phrase of the step's own: one the plain definition would still read would leave the step ambiguous. */
export function semanticPhraseCheck(project: EditorProject, migrating: Migrating | undefined, value: string, translate: Translator): { ok: boolean; message?: string } {
  const typed = value.trim();
  if (typed === '') return { ok: false, message: translate('editor.wizard.content.required') };
  if (migrating !== undefined && project.reads(typed, migrating.pattern)) return { ok: false, message: translate('editor.wizard.definition.migration.phrase.stillRead') };
  return { ok: true };
}

/** The plain definition's file once it is removed, only this step having used it. */
export function withoutPlain(project: EditorProject, migrating: Migrating): string {
  const source = project.textOf(migrating.file);
  const statement = definitionStatementAt(source, migrating.line);
  return statement === undefined ? source : source.slice(0, statement.start) + source.slice(statement.end);
}

/** The semantic definition in the plain one's place, its imports added: what the shared body still plays stays in its file. */
export function writtenInPlace(project: EditorProject, shaped: Shaped & { readonly spec: DefinitionSpec }, migrating: Migrating, style: SourceStyle, translate: Translator): { file: FileWritten; cursor: number } {
  const before = project.textOf(migrating.file);
  const withImports = addImports(before, shaped.imports(migrating.file, before));
  const added = withImports.split('\n').length - before.split('\n').length;
  const statement = definitionStatementAt(withImports, migrating.line + added);
  const generated = inLineEndingsOf(withImports, definitionSource(shaped.spec, style));
  const lineEnding = withImports.includes('\r\n') ? '\r\n' : '\n';
  const why = translate('editor.wizard.files.inPlace', { step: `${shaped.spec.keyword} ${shaped.spec.pattern}` });
  if (statement === undefined) return { file: { uri: uriOf(migrating.file), before, after: withImports, why }, cursor: 0 };
  const after = `${withImports.slice(0, statement.start)}${generated.text}${lineEnding}${lineEnding}${withImports.slice(statement.end)}`;
  return { file: { uri: uriOf(migrating.file), before, after, why }, cursor: statement.start + generated.cursor };
}

/** What the summary says of the plain definition. */
export function migrationSummary(project: EditorProject, migration: Migration, migrating: Migrating | undefined, translate: Translator): string[] {
  switch (migration.kind) {
    case 'none':
      return [];
    case 'replaces':
      return [translate('editor.wizard.definition.migration.removed', { file: path.relative(project.displayRoot, migrating!.file) })];
    case 'legacy':
      return [translate('editor.wizard.definition.migration.legacy', { count: migration.migrating.otherSteps })];
    case 'rephrased':
      return [translate('editor.wizard.definition.migration.rephrased', { step: migration.shaped.rewrittenStep!, count: migration.others })];
  }
}
