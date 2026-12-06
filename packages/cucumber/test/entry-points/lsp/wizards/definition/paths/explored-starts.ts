import path from 'node:path';
import { diskSources } from '../../../../../../src/analysis/sources/project-sources';
import { resolveIntegrationBase } from '../../../../../../src/configuration/project/integration-base';
import { analysedProject } from '../../../../../../src/entry-points/lsp/workspace/analysed-project';
import type { EditorProject } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import { uriOf } from '../../../../../../src/entry-points/lsp/workspace/locations';
import { wizardAt } from '../../../../../../src/entry-points/lsp/wizards/wizard-start';
import type { Wizard } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { Translator } from '../../../../../../src/i18n';
import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';

/** A project of the repository, analysed as the server analyses it, read where it lies: the assistant writes nothing. */
export function projectAt(directory: string): EditorProject {
  const root = resolveIntegrationBase(directory);
  return analysedProject(root, directory, diskSources);
}

/** A step to create the definition of, in a scenario of its own after the steps it follows. */
export interface ExploredStart {
  readonly before: readonly string[];
  readonly step: string;
  readonly docString?: string;
  /** A data table under the step, its first row the heading. */
  readonly table?: readonly (readonly string[])[];
}

/** The feature the editor holds and the disk does not: one scenario, the step last, its 0-based line. */
export interface ExploredFeature {
  readonly file: string;
  readonly uri: string;
  readonly text: string;
  readonly line: number;
}

export function exploredFeature(project: EditorProject, start: ExploredStart): ExploredFeature {
  const file = path.join(project.root, 'features/explored/explored.feature');
  const docString = start.docString === undefined ? [] : ['      """', ...start.docString.split('\n').map((line) => `      ${line}`), '      """'];
  const table = (start.table ?? []).map((row) => `      | ${row.join(' | ')} |`);
  const lines = [
    'Feature: Explored',
    '',
    '  Scenario: Explored',
    ...start.before.map((step) => `    ${step}`),
    `    ${start.step}`,
    ...docString,
    ...table,
    '',
  ];
  return {
    file,
    uri: uriOf(file),
    text: lines.join('\n'),
    line: 3 + start.before.length,
  };
}

/** The assistant opened on the step of the explored feature, as the editor offers it: on a step no definition reads, or a plain one. */
export function definitionWizardOn(project: EditorProject, start: ExploredStart, translate: Translator): Wizard {
  const { file, uri, text, line } = exploredFeature(project, start);
  const steps = project.stepsOf(file, text);
  const status = steps.find((candidate) => candidate.line === line)?.status;
  if (status !== 'undefined' && status !== 'plain') throw new Error(`« ${start.step} » is ${status}: the editor offers no assistant on it.`);
  const documents = {
    featureOf: (asked: string) => (asked === uri ? { uri, text, steps } : undefined),
    textOf: (asked: string) => (asked === uri ? text : project.textOf(asked)),
  };
  return wizardAt(
    {
      kind: 'definition',
      at: {
        uri,
        range: { start: { line, character: 4 }, end: { line, character: 4 } },
      },
    },
    project,
    documents,
    translate,
  );
}

/** Texts an author would type, from the shape of the question: a name, a file, a duration, a content. */
export function textSamples(step: Extract<WizardStep, { kind: 'text' }>): readonly string[] {
  const id = step.id;
  const samples = [step.placeholder ?? ''];
  if (/file/i.test(id)) samples.push('steps/explored.steps.ts');
  if (/duration|within|budget/i.test(id)) samples.push('2 seconds', '500 milliseconds');
  if (/payload|rows|content|body/i.test(id)) samples.push('{ "id": "o-1" }', '[{ "id": "o-1" }]');
  if (step.multiline) samples.push('{ "id": "o-1" }');
  // The step rewritten as an author would, naming who acts: the field shows no example of one to copy.
  if (id === 'actorStep') samples.push('the customer cancels the order "42"');
  samples.push('exploredThing', 'explored value', 'GET /explored/:id', 'explored-key', 'customer');
  return samples.filter((sample) => sample.trim() !== '');
}
