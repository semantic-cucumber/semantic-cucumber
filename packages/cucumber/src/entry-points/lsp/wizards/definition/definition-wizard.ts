import path from 'node:path';
import type { Translator } from '../../../../i18n';
import { definitionSource, insertDefinition, type DefinitionSpec } from '../../../../authoring/templates/definition-source';
import { sourceStyleOf, type SourceStyle } from '../../../../authoring/source/source-style';
import { contentCheck } from '../content-step';
import { actingCheck } from './definition-acting';
import type { DefinitionContext, Shaped } from './definition-context';
import { definitionFileAsked, likeliestFile } from './definition-files';
import { migrationOf, migrationSummary, SEMANTIC_PHRASE, semanticPhraseCheck, withoutPlain, writtenInPlace, type Migration } from './definition-migration';
import { givenShaped } from './given/definition-given';
import { observedCallCheck } from './definition-observed-call';
import { observedRowCheck } from './then/definition-observed-row';
import { partNamedCheck, thenShaped } from './then/definition-then';
import { whenShaped } from './when/definition-when';
import type { EditorProject } from '../../workspace/editor-project';
import { appliedEdits, presentationEdits, presentationOf, rewrittenStep } from '../../workspace/feature-edits';
import { readFeatureSteps } from '../../workspace/feature-steps';
import { rolesIn } from './given/given-actor';
import { lineRange, uriOf } from '../../workspace/locations';
import type { WizardStart } from '../../protocol';
import { systemDeclaredCheck } from './systems/system-declaration';
import { newPageCheck } from '../page-declaration';
import { DURATION } from './then/absence-budget';
import { unreadRowsWarnings } from './then/unread-rows';
import { unusedValuesWarnings } from './then/unused-values';
import { newElementCheck } from '../element-declaration';
import { sketching, walkUntilPending, type AskedStep, type Sketch, type Walk, type Wizard, type WizardAnswers } from '../wizard-walk';
import { eventDeclaredCheck } from './when/event-declaration';
import { filesShown, workspaceEdit, type FileWritten } from '../../workspace/workspace-edits';

export type { DefinitionContext, DefinitionKeyword } from './definition-context';

/**
 * Creating a definition, as a walk of questions: the answers given so far decide the next one, until the definition is
 * known — what it does, what it touches, who acts, which use case, which file —, previewed as it takes shape.
 */
export function definitionWizard(project: EditorProject, context: DefinitionContext, translate: Translator): Wizard {
  // A typed answer is checked against those it follows: the server walks them before each check.
  let walked: WizardAnswers = [];
  return {
    title: translate('editor.wizard.definition.title'),
    subject: `${context.keyword} ${context.outline?.written ?? context.stepText}`,
    check: (step, value) => checkAnswer(project, context, step, value, walked, translate),
    walk: (answers, tentative) => {
      walked = answers;
      return walkUntilPending(answers, (ask) => {
        const first = shapedFor(ask, project, context, translate);
        const declared = first.declaresActor;
        if (!isSpecified(first)) {
          return declared === undefined ? {} : { preview: declared.preview, files: filesShown(project.displayRoot, declared.files), result: { edit: workspaceEdit(declared.files) } };
        }
        const reshape = (stepText: string) => shapedFor(ask, project, { ...context, stepText, migrating: undefined }, translate);
        const migration = migrationOf(ask, project, context, first, reshape, translate);
        const shaped = migration.shaped;
        if (!isSpecified(shaped)) return {};
        const placed = placedFor(ask, project, context, shaped, migration, translate);
        return {
          preview: previewOf(project, shaped, placed.file, translate),
          ...warningsFor(project, context, shaped, translate),
          summary: [
            ...migrationSummary(project, migration, context.migrating, translate),
            ...(shaped.declaresScreen?.unlisted ?? []),
            ...(shaped.createsUseCase === true ? [translate('editor.wizard.definition.summary.useCase')] : []),
          ],
          ...finishedWith(project, context, shaped, placed.written, placed.besides, translate),
        };
      }, tentative);
    },
  };
}

/** A definition to write, beyond the declarations on the way. */
type Specified = Shaped & { readonly spec: DefinitionSpec };

function isSpecified(shaped: Shaped): shaped is Specified {
  return shaped.spec !== undefined;
}

interface Placed {
  readonly file: string;
  readonly written: DefinitionWritten;
  /** The plain definition's file, left without it, when the semantic one goes elsewhere. */
  readonly besides: readonly FileWritten[];
}

/** Where the definition goes: in the plain one's place when it keeps its body, else in the file the author picks. */
function placedFor(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, shaped: Specified, migration: Migration, translate: Translator): Placed {
  if (migration.kind === 'legacy') {
    const { file } = migration.migrating;
    const inPlace = writtenInPlace(project, shaped, migration.migrating, styleFor(project, shaped, file), translate);
    return { file, written: { file: inPlace.file, cursor: positionOf(inPlace.file.after, inPlace.cursor) }, besides: [] };
  }
  const file = definitionFileAsked(sketching(ask, () => ({ preview: previewOf(project, shaped, undefined, translate), ...warningsFor(project, context, shaped, translate) })), project, shaped.relation, translate);
  const plain = context.migrating;
  if (migration.kind !== 'replaces' || plain === undefined) return { file, written: definitionWritten(project, shaped, file, translate), besides: [] };
  const left = withoutPlain(project, plain);
  if (file === plain.file) return { file, written: definitionWritten(project, shaped, file, translate, left), besides: [] };
  return { file, written: definitionWritten(project, shaped, file, translate), besides: [{ uri: uriOf(plain.file), before: project.textOf(plain.file), after: left, why: translate('editor.wizard.files.plainRemoved') }] };
}

function positionOf(text: string, offset: number): { line: number; character: number } {
  const lines = text.slice(0, offset).split('\n');
  return { line: lines.length - 1, character: lines.at(-1)!.length };
}

function shapedFor(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  switch (context.keyword) {
    case 'When':
      return whenShaped(ask, project, context, translate);
    case 'Then':
      return thenShaped(ask, project, context, sketchOf(project, translate), translate);
    case 'Given':
      return givenShaped(ask, project, context, sketchOf(project, translate), translate);
  }
}

function warningsFor(project: EditorProject, context: DefinitionContext, shaped: Specified, translate: Translator): Pick<Walk, 'warnings'> {
  const warnings = [...unusedValuesWarnings(shaped.spec, translate), ...unreadRowsWarnings(project, context, shaped, translate)];
  return warnings.length === 0 ? {} : { warnings };
}

/** The preview of a definition known in part, while its next question waits. */
function sketchOf(project: EditorProject, translate: Translator): (spec: DefinitionSpec) => Sketch {
  return (spec) => ({ preview: previewOf(project, { spec, imports: () => [] }, undefined, translate) });
}

function checkAnswer(project: EditorProject, context: DefinitionContext, step: string, value: string, walked: WizardAnswers, translate: Translator): { ok: boolean; message?: string } {
  if (step === 'actorStep') return actingCheck(project, context, value, translate);
  if (step === SEMANTIC_PHRASE) return semanticPhraseCheck(project, context.migrating, value, translate);
  if (step === 'roles') {
    const roles = rolesIn(value);
    return roles.length === 0 ? { ok: false, message: translate('editor.wizard.definition.roles.none') } : { ok: true, message: roles.join(' · ') };
  }
  const declaring = systemDeclaredCheck(project, step, value, walked, translate) ?? partNamedCheck(step, value, translate) ?? eventDeclaredCheck(project, step, value, walked, translate) ?? newPageCheck(project, step, value.trim(), translate) ?? newElementCheck(project, step, value.trim(), walked, translate) ?? observedCallCheck(project, step, value, translate) ?? observedRowCheck(project, step, value, translate);
  if (declaring !== undefined) return declaring;
  if (/^(duration|goneWithin|appearWithin)\d*$/.test(step)) return DURATION.test(value.trim()) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.duration.invalid') };
  const content = /^(payload|rows)\d+$/.exec(step);
  if (content !== null) return contentCheck(content[1] === 'payload' ? 'answer' : 'row', value, false, translate);
  if (step === 'fileName') return /^[\w./-]+\.(ts|js|mts|cts)$/.test(value.trim()) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.fileName.invalid') };
  return value.trim() === '' ? { ok: false, message: translate('editor.wizard.content.required') } : { ok: true };
}

/** The code as it stands, in the style of the file it goes into, or of the likeliest one until the author says. */
function previewOf(project: EditorProject, shaped: Specified, file: string | undefined, translate: Translator): NonNullable<Sketch['preview']> {
  const target = file ?? likeliestFile(project, shaped.relation);
  return { title: translate('editor.wizard.preview.definition'), file: target === undefined ? '' : path.relative(project.displayRoot, target), code: definitionSource(shaped.spec, styleFor(project, shaped, file)).text };
}

/** The style of the file written to; a new file takes the style of the likeliest one. */
function styleFor(project: EditorProject, shaped: Specified, file: string | undefined): SourceStyle {
  const model = (file === undefined ? undefined : existingText(project, file)) ?? existingText(project, likeliestFile(project, shaped.relation) ?? '');
  return sourceStyleOf(model ?? '');
}

/** The text of a steps file the project has; none for a file to create. */
function existingText(project: EditorProject, file: string): string | undefined {
  return project.declarations.some((declaration) => path.join(project.root, declaration.file) === file) ? project.textOf(file) : undefined;
}

interface DefinitionWritten {
  readonly file: FileWritten;
  /** Where the author's cursor goes in it: the one thing left to write. */
  readonly cursor: { readonly line: number; readonly character: number };
}

/** The steps file with the definition among those of its keyword, its imports added; `source` when it is already changed. */
function definitionWritten(project: EditorProject, shaped: Specified, file: string, translate: Translator, changed?: string): DefinitionWritten {
  const before = existingText(project, file);
  const source = changed ?? before ?? '';
  const inserted = insertDefinition(source, definitionSource(shaped.spec, styleFor(project, shaped, file)), shaped.imports(file, source), shaped.spec.keyword);
  const why = translate('editor.wizard.files.definition', { step: `${shaped.spec.keyword} ${shaped.spec.pattern}` });
  return { file: { uri: uriOf(file), ...(before === undefined ? {} : { before }), after: inserted.text, why }, cursor: positionOf(inserted.text, inserted.cursor) };
}

/** The feature as the definition leaves it: the step rewritten, the name presented, or untouched. */
function featureWritten(project: EditorProject, context: DefinitionContext, shaped: Specified, translate: Translator): FileWritten | undefined {
  if (shaped.rewrittenStep === undefined && shaped.introduces === undefined) return undefined;
  const { uri, text, line } = context.feature;
  const steps = readFeatureSteps(text);
  const step = steps.find((candidate) => candidate.line === line);
  if (step === undefined) return undefined;
  let after = shaped.rewrittenStep === undefined ? text : rewrittenStep(text, step, shaped.rewrittenStep);
  const why = shaped.rewrittenStep === undefined ? [] : [translate('editor.wizard.definition.summary.rewritten', { step: shaped.rewrittenStep })];
  if (shaped.introduces !== undefined) {
    const presentation = presentationOf(project, after, shaped.introduces.name, shaped.introduces.typeName);
    after = appliedEdits(after, presentationEdits(after, steps, step, presentation).edits);
    why.push(translate('editor.wizard.presentation.summary', { name: shaped.introduces.name, step: presentation }));
  }
  return { uri, before: text, after, why: why.join(' ') };
}

/** The definition first, then what is declared on the way in the order it was decided, then the feature. */
function finishedWith(project: EditorProject, context: DefinitionContext, shaped: Specified, written: DefinitionWritten, besides: readonly FileWritten[], translate: Translator): Pick<Walk, 'files' | 'result'> {
  const feature = featureWritten(project, context, shaped, translate);
  const at = { uri: written.file.uri, range: lineRange(written.cursor.line, written.cursor.character) };
  const next: WizardStart | undefined = shaped.createsUseCase === true ? { kind: 'useCase', at } : undefined;
  const files = [written.file, ...besides, ...(shaped.declaresActor?.files ?? []), ...(shaped.declaresSystems ?? []).flatMap((system) => system.files), ...(shaped.declaresEvent?.files ?? []), ...(shaped.declaresScreen?.files ?? []), ...(feature === undefined ? [] : [feature])];
  return { files: filesShown(project.displayRoot, files), result: { edit: workspaceEdit(files), reveal: at, ...(next === undefined ? {} : { next }) } };
}

