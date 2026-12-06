import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Translator } from '../../../i18n';
import { definitionStatementAt } from '../../../authoring/source/definition-statements';
import { contentLeftAt, contentWizard } from './content-wizard';
import { composedSteps } from '../composer/composed-steps';
import type { DefinitionContext, Migrating } from './definition/definition-context';
import { observedCallOn } from '../composer/observed-call';
import { observedRowOn } from '../composer/observed-row';
import { definitionWizard, type DefinitionKeyword } from './definition/definition-wizard';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { exampleRowsOf } from '../workspace/feature-steps';
import { withExampleValues } from '../../../vocabulary/scenario-identity';
import { presentationWizard, type FeatureAt } from './presentation-wizard';
import { composedFeature, type ComposedFeature } from '../composer/composed-feature';
import { lineRange } from '../workspace/locations';
import type { ChosenUseCase, ComposedStepRef, Location, WizardStart } from '../protocol';
import { camelCase } from '../../../authoring/planning/naming';
import { NEW_USE_CASE } from './definition/when/definition-when';
import { rebasedEdit } from '../workspace/workspace-edits';
import { useCaseWizard } from './use-case-wizard';
import { valueWizard } from './value-wizard';
import { phrasePlaceAt } from './phrase-place';
import type { Wizard } from './wizard-walk';
import type { ObservedScenario } from '../../../model/facts/run/observed-run';

export class WizardStartRefused extends Error {}

/** The documents as the editor holds them. */
export interface EditorDocuments {
  featureOf(uri: string): FeatureAt | undefined;
  textOf(uri: string): string;
  /** What the last run of the scenario whose heading is at this 1-based line observed, when it was observed. */
  observedOf?(uri: string, line: number): ObservedScenario | undefined;
}

/** The assistant a start names, on the step or the code it starts from. */
export function wizardAt(start: WizardStart, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  if ('composed' in start) return composedAt(start.kind, start.composed, project, documents, translate);
  switch (start.kind) {
    case 'presentation':
      return presentationAt(start.at, project, documents, translate);
    case 'content':
      return contentAt(start.at, project, translate);
    case 'useCase':
      return useCaseAt(start.at, project, documents, translate);
    case 'definition':
      return definitionAt(start.at, project, documents, translate);
    case 'value':
      return valueAt(start.at, project, documents, translate);
  }
}

function valueAt(at: Location, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  const text = documents.textOf(at.uri);
  const found = phrasePlaceAt(project, at.uri, text, at.range);
  if (found === undefined) throw new WizardStartRefused('No value of a phrase at this place of a steps file.');
  return valueWizard(project, found, at.uri, text, translate);
}

function presentationAt(at: Location, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  const feature = documents.featureOf(at.uri);
  const step = feature?.steps.find((candidate) => candidate.line === at.range.start.line);
  if (feature === undefined || step === undefined) throw new WizardStartRefused('No step at this place of a feature.');
  return presentationWizard(project, feature, step, translate);
}

function contentAt(at: Location, project: EditorProject, translate: Translator): Wizard {
  const found = contentLeftAt(project, at);
  if (found === undefined) throw new WizardStartRefused('Nothing is left to write here.');
  const text = project.textOf(path.join(project.root, found.declaration.file));
  return contentWizard(project, found.declaration, found.left, at.uri, text, translate);
}

function useCaseAt(at: Location, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  const text = documents.textOf(at.uri);
  const line = text.split('\n')[at.range.start.line] ?? '';
  const receiver = /([\p{L}_$][\p{L}\p{N}_$]*)\.performs\(\s*$/u.exec(line.slice(0, at.range.start.character));
  if (receiver === null) throw new WizardStartRefused('No performs( at this place of a steps file.');
  const typed = line.slice(at.range.start.character, at.range.end.character);
  return useCaseWizard(project, { uri: at.uri, file: fileURLToPath(at.uri), text, range: at.range, typed, subject: `${receiver[0]}${typed}` }, translate);
}

const KEYWORD_OF_ROLE: Readonly<Record<string, DefinitionKeyword>> = { context: 'Given', action: 'When', outcome: 'Then' };
const SERVED: readonly DefinitionKeyword[] = ['Given', 'When', 'Then'];

function definitionAt(at: Location, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  const feature = documents.featureOf(at.uri);
  const step = feature?.steps.find((candidate) => candidate.line === at.range.start.line);
  if (feature === undefined || step === undefined) throw new WizardStartRefused('No step at this place of a feature.');
  return definitionOn(feature, step, project, translate);
}

/**
 * A step of the scenario composed: the assistant works on the feature as it reads with the scenario in it, and what
 * it changes there is written over the feature the editor holds, the scenario with it.
 */
function composedAt(kind: 'definition' | 'presentation', composed: ComposedStepRef, project: EditorProject, documents: EditorDocuments, translate: Translator): Wizard {
  const feature = composedFeature(documents.textOf(composed.uri), composed);
  const steps = project.stepsOf(fileURLToPath(composed.uri), feature.text);
  const step = steps.find((candidate) => candidate.blockLine === feature.start && candidate.line === feature.start + composed.step);
  if (step === undefined) throw new WizardStartRefused('No step at this line of the scenario composed.');
  const at: FeatureAt = { uri: composed.uri, text: feature.text, steps };
  if (kind === 'presentation') return writingTheScenario(presentationWizard(project, at, step, translate), feature);
  const observed = feature.replaces ? documents.observedOf?.(composed.uri, feature.start + 1) : undefined;
  const views = composedSteps(project, feature, translate).map(({ view }) => view);
  const observedCall = observed === undefined ? undefined : observedCallOn(views, observed, composed, composed.step, translate);
  const observedRow = observed === undefined || observedCall !== undefined ? undefined : observedRowOn(views, observed, composed, composed.step, translate);
  const wizard = definitionOn(at, step, project, translate, { observedCall, observedRow });
  const chosen = composed.useCase;
  return writingTheScenario(chosen === undefined || step.role !== 'action' ? wizard : playingTheUseCase(wizard, chosen, project), feature);
}

/**
 * The use case the author said the scenario tests: the When plays it, so neither what it does nor which use case is
 * asked again; a new one is declared next, already named and described.
 */
function playingTheUseCase(wizard: Wizard, chosen: ChosenUseCase, project: EditorProject): Wizard {
  const existing = 'existing' in chosen && project.action(chosen.existing) !== undefined ? chosen.existing : undefined;
  const described = 'described' in chosen ? chosen.described.trim() : undefined;
  return {
    ...wizard,
    answered: [...(wizard.answered ?? []), ['operation', 'ActorPerforms'], ['action', existing ?? NEW_USE_CASE]],
    walk: (answers) => {
      const walk = wizard.walk(answers);
      const next = walk.result?.next;
      if (next === undefined || described === undefined || described === '') return walk;
      return { ...walk, result: { ...walk.result!, next: { ...next, answers: [['name', camelCase(described)], ['description', described]] } } };
    },
  };
}

function writingTheScenario(wizard: Wizard, feature: ComposedFeature): Wizard {
  return {
    ...wizard,
    walk: (answers) => {
      const walk = wizard.walk(answers);
      if (walk.result === undefined) return walk;
      const edit = rebasedEdit(walk.result.edit, feature.uri, feature.text, feature.written);
      return { ...walk, result: { ...walk.result, edit, scenario: { uri: feature.uri, range: lineRange(feature.start) } } };
    },
  };
}

/** What the run observed on the step that the definition is made of. */
type ObservedOnStep = Pick<DefinitionContext, 'observedCall' | 'observedRow'>;

/** A step of a feature: its keyword as its role reads, the names presented before it, whether a DocString follows it. */
function definitionOn(feature: FeatureAt, step: ResolvedStep, project: EditorProject, translate: Translator, observed: ObservedOnStep = {}): Wizard {
  const keyword = step.role === undefined ? undefined : KEYWORD_OF_ROLE[step.role];
  if (keyword === undefined || !SERVED.includes(keyword)) throw new WizardStartRefused('The definitions of this step are not served yet.');
  const before = feature.steps.filter((candidate) => candidate.inBackground || (candidate.blockLine === step.blockLine && candidate.line < step.line));
  const withDocString = /^\s*("""|```)/.test(feature.text.split('\n')[step.line + 1] ?? '');
  const migrating = step.status === 'plain' ? migratingOf(project, feature, step) : undefined;
  const rows = exampleRowsOf(feature.text, step.blockLine).map((row) => row.values);
  // A row a definition already reads would be read twice by a phrase drawn from it: the phrase comes from one left
  // unread, or, migrating, from one the migrated definition reads.
  const readers = (row: ReadonlyMap<string, string>) => project.matchesOf(withExampleValues(step.text, row)).map((match) => match.declaration);
  const drawnFrom = migrating === undefined ? rows.find((row) => readers(row).length === 0) : rows.find((row) => readers(row).some((declaration) => isMigrated(project, declaration, migrating)));
  const row = drawnFrom ?? rows[0];
  return definitionWizard(
    project,
    {
      keyword,
      stepText: row === undefined ? step.text : withExampleValues(step.text, row),
      ...(row === undefined ? {} : { outline: { written: step.text, row, rows } }),
      introduced: project.presentedNames(step, before),
      withDocString,
      feature: { uri: feature.uri, text: feature.text, line: step.line },
      ...(migrating === undefined ? {} : { migrating }),
      ...(observed.observedCall === undefined ? {} : { observedCall: observed.observedCall }),
      ...(observed.observedRow === undefined ? {} : { observedRow: observed.observedRow }),
    },
    translate,
  );
}

/** The plain definition a step plays, where it is written, and the other steps it reads. */
function isMigrated(project: EditorProject, declaration: { readonly file: string; readonly line: number }, migrating: Migrating): boolean {
  return path.join(project.root, declaration.file) === migrating.file && declaration.line - 1 === migrating.line;
}

function migratingOf(project: EditorProject, feature: FeatureAt, step: ResolvedStep): Migrating | undefined {
  // A step of an outline may be read by a definition per row: the plain one is migrated, a semantic one stays.
  const declaration = step.played.flatMap((played) => played.matches).find((match) => match.declaration.operation === undefined)?.declaration;
  if (declaration === undefined) return undefined;
  const file = path.join(project.root, declaration.file);
  const statement = definitionStatementAt(project.textOf(file), declaration.line - 1);
  if (statement === undefined) return undefined;
  const here = fileURLToPath(feature.uri);
  // A step of another scenario keeps needing the plain body however its text compares to this one's: the same text
  // played elsewhere is the commonest sharing of all. This feature is read as the editor holds it, its lines those of
  // the step: on the disk, unsaved, they may be shifted.
  const reads = (candidate: ResolvedStep) => candidate.played.some(({ matches }) => matches.some((match) => match.declaration === declaration));
  const otherSteps = [
    ...project.stepsReading(declaration).filter(({ file: other }) => other !== here).map(({ step: candidate }) => candidate),
    ...feature.steps.filter((candidate) => candidate.line !== step.line && reads(candidate)),
  ];
  const others = otherSteps.flatMap((candidate) => candidate.played.map((played) => played.text));
  return { file, line: declaration.line - 1, pattern: declaration.pattern, body: statement.body, others: [...new Set(others)], otherSteps: otherSteps.length };
}
