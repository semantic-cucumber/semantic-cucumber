import path from 'node:path';
import type { Translator } from '../../../../i18n';
import type { ActionDeclaration } from '../../../../analysis/declarations/actions';
import type { StepDeclaration } from '../../../../analysis/declarations/step-declarations';
import type { NarrativeRole } from '../../../../vocabulary/steps/narrative-role';
import type { EditorProject } from '../../workspace/editor-project';
import type { WizardOption } from '../../protocol';
import type { AskedStep } from '../wizard-walk';

export const NEW_FILE = 'new';

/** The definitions a new one is related to — on the same system, of the same domain —, and how the file step says so. */
export interface Relation {
  readonly isRelated: (declaration: StepDeclaration) => boolean;
  readonly section: string;
  readonly count: (related: number) => string;
}

export interface DefinitionFile {
  readonly file: string;
  readonly definitions: number;
  readonly related: number;
}

/** Where a new definition may go: the steps files holding definitions related to it first, then the fullest. */
function definitionFiles(project: EditorProject, isRelated: (declaration: StepDeclaration) => boolean = () => false): DefinitionFile[] {
  const files = new Map<string, { definitions: number; related: number }>();
  for (const declaration of project.declarations) {
    const file = path.join(project.root, declaration.file);
    const counts = files.get(file) ?? { definitions: 0, related: 0 };
    counts.definitions += 1;
    if (isRelated(declaration)) counts.related += 1;
    files.set(file, counts);
  }
  return [...files]
    .map(([file, counts]) => ({ file, ...counts }))
    .sort((left, right) => right.related - left.related || right.definitions - left.definitions || left.file.localeCompare(right.file));
}

/** The definitions written with this operation, under this role: `When.MessageReceived`. */
export function withOperation(role: NarrativeRole, operation: string): (declaration: StepDeclaration) => boolean {
  return (declaration) => declaration.role === role && declaration.operation === operation;
}

/** The definitions performing a use case declared in the same file as this one: its domain. */
export function performingUseCasesBeside(project: EditorProject, action: ActionDeclaration): (declaration: StepDeclaration) => boolean {
  const file = project.useCaseSite(action.name)?.file;
  const domain = new Set(project.useCaseSites().filter((site) => site.file === file).map((site) => site.name));
  return (declaration) => declaration.performs !== undefined && domain.has(declaration.performs);
}

/** The file the definition goes into: one of the steps files, the related ones first, or a new one beside them. */
export function definitionFileAsked(ask: (step: AskedStep) => string, project: EditorProject, relation: Relation | undefined, translate: Translator): string {
  const files = definitionFiles(project, relation?.isRelated);
  const display = (file: string) => path.relative(project.displayRoot, file);
  const shared = sharedFolder(project.displayRoot, files.map((file) => file.file));
  const option = (file: DefinitionFile, counted: boolean): WizardOption => ({
    id: display(file.file),
    label: shared === undefined ? display(file.file) : path.relative(shared, file.file),
    description: [...(counted && relation !== undefined ? [relation.count(file.related)] : []), translate('editor.wizard.definition.file.definitions', { count: file.definitions })].join(' · '),
    tags: [],
  });
  const related = files.filter((file) => file.related > 0);
  const others = files.filter((file) => file.related === 0);
  const sections =
    relation === undefined || related.length === 0
      ? [{ options: others.map((file) => option(file, false)) }]
      : [
          { label: relation.section, options: related.map((file) => option(file, true)) },
          { label: translate('editor.wizard.definition.file.others'), options: others.map((file) => option(file, false)) },
        ];
  const chosen = ask({
    kind: 'choice',
    id: 'file',
    label: translate('editor.wizard.definition.file.label'),
    question: translate('editor.wizard.definition.file.question'),
    ...(shared === undefined ? {} : { hint: translate('editor.wizard.definition.file.folder', { folder: display(shared) }) }),
    sections,
    pinned: [{ id: NEW_FILE, label: translate('editor.wizard.definition.file.new'), tags: [] }],
    filters: [],
    recall: (_told, answer) => (answer === NEW_FILE ? '' : translate('editor.wizard.definition.file.recall', { file: answer })),
  });
  if (chosen !== NEW_FILE) return path.join(project.displayRoot, chosen);
  // init writes no steps file: the first one opens steps/ under the suite, where a run looks for the definitions.
  const folder = files[0] === undefined ? path.join(project.root, 'steps') : path.dirname(files[0].file);
  const name = ask({
    kind: 'text',
    id: 'fileName',
    label: translate('editor.wizard.definition.fileName.label'),
    question: translate('editor.wizard.definition.fileName.question'),
    hint: translate('editor.wizard.definition.fileName.hint', { folder: display(folder) || '.' }),
    value: 'new.steps.ts',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.fileName.recall', { file: told.trim() }),
  });
  return path.join(folder, name.trim());
}

/** The folder every file sits in, said once above them rather than on each; none when it is the project's root. */
function sharedFolder(root: string, files: readonly string[]): string | undefined {
  const [first, ...others] = files.map((file) => path.dirname(file).split(path.sep));
  if (first === undefined) return undefined;
  let length = 0;
  while (length < first.length && others.every((other) => other[length] === first[length])) length += 1;
  const folder = first.slice(0, length).join(path.sep);
  const relative = path.relative(root, folder);
  return relative === '' || relative.startsWith('..') ? undefined : folder;
}

/** The file a definition would most likely go into: what the preview is written for until the author says. */
export function likeliestFile(project: EditorProject, relation: Relation | undefined): string | undefined {
  return definitionFiles(project, relation?.isRelated)[0]?.file;
}
