import path from 'node:path';
import { HTTP_ACCESSES } from '../../../vocabulary/outcome-kind';
import type { MessageKey, Translator } from '../../../i18n';
import { specifierFrom } from '../../../authoring/source/registration';
import { addImport } from '../../../authoring/source/source-edits';
import { sourceStyleOf, type SourceStyle } from '../../../authoring/source/source-style';
import { useCaseNameOf } from '../../../authoring/planning/use-case-name';
import { blankLineBeforeExec, describeName, ROUTE, routeParameters, uiUseCaseSource, useCaseSource, type HttpAccess, type UiUseCaseSpec, type UseCaseSpec } from '../../../authoring/templates/use-case-source';
import type { EditorProject } from '../workspace/editor-project';
import { lineRange, uriOf } from '../workspace/locations';
import type { Range, WizardOption } from '../protocol';
import { walkUntilPending, type AskedStep, type Wizard } from './wizard-walk';
import { filesShown, workspaceEdit, type FileWritten } from '../workspace/workspace-edits';
import { drafted, UNANSWERED } from './draft-source';
import { semanticsDirOf } from './definition/systems/system-declaration';
import { NEW_PAGE, newPageAsked, newPageCheck, newPageOption, newPageWritten, pageAccessStep } from './page-declaration';
import type { PageAccess } from '../../../vocabulary/outcome-kind';
import { performedCall } from './performed-call';

const LIBRARY = '@semantic-cucumber/cucumber';
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const NEW_FILE = 'new';
type OpenedPage = Pick<ReturnType<EditorProject['routedPageSites']>[number], 'name' | 'route' | 'file'>;

/** The declaration as it takes shape: what is not answered yet is left out of the preview. */
type Shown =
  | { readonly entry: 'http'; readonly spec: Partial<UseCaseSpec> & { readonly name: string } }
  | { readonly entry: 'ui'; readonly spec: Partial<UiUseCaseSpec> & { readonly name: string }; readonly page?: OpenedPage };

/** Where the use case is performed: the name typed in `.performs(`, in a steps file as the editor holds it. */
export interface PerformedAt {
  readonly uri: string;
  readonly file: string;
  readonly text: string;
  readonly range: Range;
  readonly typed: string;
  /** `actor.performs(closeAccount`. */
  readonly subject: string;
}

interface UseCaseFile {
  readonly file: string;
  readonly useCases: number;
  readonly performedHere: number;
}

/**
 * Declaring the use case a definition performs, as a walk of questions — its name, its domain's file, its route or its
 * page, who may call it and what it does — previewed as it takes shape,
 * then written with its imports.
 */
export function useCaseWizard(project: EditorProject, performed: PerformedAt, translate: Translator): Wizard {
  const files = useCaseFiles(project, performed.file);
  const isFree = (name: string) => IDENTIFIER.test(name) && project.useCaseSite(name) === undefined;
  const display = (file: string) => path.relative(project.displayRoot, file);
  const finished = finishedWith(project, performed, translate);
  return {
    title: translate('editor.wizard.useCase.title'),
    subject: performed.subject,
    check: (step, value) => newPageCheck(project, step, value.trim(), translate) ?? checkAnswer(step, value.trim(), isFree, translate),
    walk: (answers) => {
      let shown: { file: string; declaration: Shown } | undefined;
      const walk = walkUntilPending(answers, (ask) => {
        const told = isFree(performed.typed) ? undefined : ask(intentStep(isFree, translate)).trim();
        const name = told === undefined ? performed.typed : nameFrom(told, ask, isFree, translate);
        const named = told === undefined ? { name } : { name, description: told };
        const file = useCaseFileAsked(ask, name, files, project, display, translate);
        const pages = project.routedPageSites();
        if (!project.declaresRoutedPages()) {
          const entry = 'http';
          shown = { file, declaration: { entry, spec: named } };
          const route = ask(routeStep(name, translate)).trim();
          shown = { file, declaration: { entry, spec: { ...named, route } } };
          const access = ask(accessStep(route, translate)) as HttpAccess;
          shown = { file, declaration: { entry, spec: { ...named, route, access } } };
          const description = told ?? ask(descriptionStep(name, translate)).trim();
          shown = { file, declaration: { entry, spec: { ...named, route, access, description } } };
          const spec: UseCaseSpec = { name, route, access, description };
          return finished(name, file, [useCaseFileWritten(project, file, files, { entry, spec }, translate)], routeParameters(route));
        }
        const entry = 'ui';
        shown = { file, declaration: { entry, spec: named } };
        const chosen = ask(pageStep(name, pages, translate));
        const created = chosen === NEW_PAGE ? newPageAsked(ask, project, translate) : undefined;
        const page: OpenedPage = created ?? pages.find((candidate) => candidate.name === chosen) ?? pages[0]!;
        const opened = { name: page.name, route: page.route };
        shown = { file, declaration: { entry, spec: { ...named, page: opened }, page } };
        const pageWritten = created === undefined ? undefined : newPageWritten(project, created, ask(pageAccessStep(page.name, translate)) as PageAccess, translate);
        const access = ask(screenAccessStep(page.name, translate)) as HttpAccess;
        shown = { file, declaration: { entry, spec: { ...named, page: opened, access }, page } };
        const description = told ?? ask(descriptionStep(name, translate)).trim();
        shown = { file, declaration: { entry, spec: { ...named, page: opened, access, description }, page } };
        const spec: UiUseCaseSpec = { name, page: opened, access, description };
        const needs = routeParameters(page.route);
        return finished(name, file, [useCaseFileWritten(project, file, files, { entry, spec, page }, translate), ...(pageWritten?.files ?? [])], needs, pageWritten?.unlisted === undefined ? [] : [pageWritten.unlisted]);
      });
      const preview = shown === undefined ? undefined : previewOf(shown.declaration, project, shown.file, files);
      return { ...walk, ...(preview === undefined ? {} : { preview: { title: translate('editor.wizard.preview.useCase'), file: display(shown!.file), code: preview } }) };
    },
  };
}

/** The end of the walk: the files declared, then the call that performs the use case, where the editor lands. */
function finishedWith(project: EditorProject, performed: PerformedAt, translate: Translator) {
  return (name: string, file: string, declared: readonly FileWritten[], needs: readonly string[], unlisted: readonly string[] = []) => {
    const steps = stepsFileWritten(performed, name, file, needs, translate);
    const written = [...declared, steps.file];
    return {
      summary: unlisted,
      files: filesShown(project.displayRoot, written),
      result: {
        edit: workspaceEdit(written),
        reveal: { uri: performed.uri, range: lineRange(steps.callLine, performed.range.start.character + name.length) },
      },
    };
  };
}

/** A domain is a folder of `semantics/domains/`: a file elsewhere has none, and is told by its path in `semantics/`. */
function domainOf(file: string, semanticsDir: string): string | undefined {
  const [folder, domain, ...rest] = path.relative(semanticsDir, file).split(path.sep);
  return folder === 'domains' && domain !== undefined && rest.length > 0 ? domain : undefined;
}

function declaredInRecall(file: string, semanticsDir: string, translate: Translator): string {
  const domain = domainOf(file, semanticsDir);
  return domain === undefined ? translate('editor.wizard.useCase.file.recall', { file: path.relative(semanticsDir, file) }) : translate('editor.wizard.useCase.file.domainRecall', { domain });
}

/** The files that declare use cases: those whose use cases this steps file performs first, then the fullest. */
function useCaseFiles(project: EditorProject, stepsFile: string): UseCaseFile[] {
  const performed = new Set(project.declarations.filter((declaration) => path.join(project.root, declaration.file) === stepsFile).flatMap((declaration) => declaration.performs ?? []));
  const files = new Map<string, { useCases: number; performedHere: number }>();
  for (const site of project.useCaseSites()) {
    const counts = files.get(site.file) ?? { useCases: 0, performedHere: 0 };
    counts.useCases += 1;
    if (performed.has(site.name)) counts.performedHere += 1;
    files.set(site.file, counts);
  }
  return [...files]
    .map(([file, counts]) => ({ file, ...counts }))
    .sort((left, right) => right.performedHere - left.performedHere || right.useCases - left.useCases || left.file.localeCompare(right.file));
}

/** Asked when performs( names no free constant: the description is what the author knows, the constant follows from it. */
function intentStep(isFree: (name: string) => boolean, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'intent',
    label: translate('editor.wizard.useCase.description.label'),
    question: translate('editor.wizard.useCase.intent.question'),
    hint: translate('editor.wizard.useCase.description.hint'),
    value: '',
    placeholder: 'Delete a warehouse',
    chips: [],
    multiline: false,
    recall: (told) => {
      const description = told.trim();
      const name = useCaseNameOf(description);
      return isFree(name) ? translate('editor.wizard.useCase.intent.recall', { description, name }) : translate('editor.wizard.useCase.description.recall', { description });
    },
  };
}

function nameFrom(description: string, ask: (step: AskedStep) => string, isFree: (name: string) => boolean, translate: Translator): string {
  const proposed = useCaseNameOf(description);
  return isFree(proposed) ? proposed : ask(nameStep(proposed, translate)).trim();
}

function nameStep(typed: string, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'name',
    label: translate('editor.wizard.useCase.name.label'),
    question: translate('editor.wizard.useCase.name.question'),
    hint: translate('editor.wizard.useCase.name.hint'),
    value: typed,
    placeholder: 'deleteWarehouse',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.useCase.name.recall', { name: told }),
  };
}

function useCaseFileAsked(ask: (step: AskedStep) => string, name: string, files: readonly UseCaseFile[], project: EditorProject, display: (file: string) => string, translate: Translator): string {
  const semanticsDir = semanticsDirOf(project);
  const option = (file: UseCaseFile): WizardOption => ({
    id: display(file.file),
    label: domainOf(file.file, semanticsDir) ?? path.relative(semanticsDir, file.file),
    description: [
      ...(domainOf(file.file, semanticsDir) === undefined ? [] : [path.relative(semanticsDir, file.file)]),
      ...(file.performedHere === 0 ? [] : [translate('editor.wizard.useCase.file.performedHere', { count: file.performedHere })]),
      translate('editor.wizard.useCase.file.useCases', { count: file.useCases }),
    ].join(' · '),
    tags: [],
  });
  const here = files.filter((file) => file.performedHere > 0);
  const others = files.filter((file) => file.performedHere === 0);
  const chosen = ask({
    kind: 'choice',
    id: 'file',
    label: translate('editor.wizard.useCase.file.label'),
    question: translate('editor.wizard.useCase.file.question', { name }),
    sections: [
      ...(here.length === 0 ? [] : [{ label: translate('editor.wizard.useCase.file.here'), options: here.map(option) }]),
      ...(others.length === 0 ? [] : [{ label: translate(here.length === 0 ? 'editor.wizard.useCase.file.all' : 'editor.wizard.useCase.file.others'), options: others.map(option) }]),
    ],
    pinned: [{ id: NEW_FILE, label: translate('editor.wizard.useCase.file.new'), tags: [] }],
    filters: [],
    recall: (_told, answer) => (answer === NEW_FILE ? '' : declaredInRecall(path.join(project.displayRoot, answer), semanticsDir, translate)),
  });
  if (chosen !== NEW_FILE) return path.join(project.displayRoot, chosen);
  // A domain is a folder: a new one sits beside the others.
  const domains = files[0] === undefined ? project.root : path.dirname(path.dirname(files[0].file));
  const relative = ask({
    kind: 'text',
    id: 'useCasesFile',
    label: translate('editor.wizard.useCase.newFile.label'),
    question: translate('editor.wizard.useCase.newFile.question'),
    hint: translate('editor.wizard.useCase.newFile.hint', { folder: display(domains) || '.' }),
    value: 'my-domain/use-cases.ts',
    chips: [],
    multiline: false,
    recall: (told) => declaredInRecall(path.join(domains, told.trim()), semanticsDir, translate),
  });
  return path.join(domains, relative.trim());
}

function pageStep(name: string, pages: readonly OpenedPage[], translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'page',
    label: translate('editor.wizard.useCase.page.label'),
    question: translate('editor.wizard.useCase.page.question', { name }),
    sections: [{ options: pages.map((page) => ({ id: page.name, label: page.name, description: page.route, tags: [] })) }],
    pinned: [newPageOption(translate)],
    filters: [],
    recall: (told, answer) => (answer === NEW_PAGE ? translate('editor.wizard.useCase.newPage.recall') : translate('editor.wizard.useCase.page.recall', { page: told })),
  };
}

/** Who may play it on the page: what the screen must require, never what the app does today. */
function screenAccessStep(page: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'access',
    label: translate('editor.wizard.useCase.access.label'),
    question: translate('editor.wizard.useCase.screenAccess.question', { page }),
    sections: [
      {
        options: HTTP_ACCESSES.map((access) => ({
          id: access,
          label: translate(`editor.wizard.useCase.access.${access}`),
          description: translate(`editor.wizard.useCase.screenAccess.${access}.description`),
          tags: [],
        })),
      },
    ],
    pinned: [],
    filters: [],
    recall: (_told, answer) => translate(`editor.wizard.useCase.screenAccess.${answer as HttpAccess}.recall`),
  };
}

function routeStep(name: string, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'route',
    label: translate('editor.wizard.useCase.route.label'),
    question: translate('editor.wizard.useCase.route.question', { name }),
    hint: translate('editor.wizard.useCase.route.hint'),
    value: '',
    placeholder: 'DELETE /v1/warehouses/:id',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.useCase.route.recall', { route: told.trim() }),
  };
}

/** Who may call the route: what the route must require, never what the service does today. */
function accessStep(route: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'access',
    label: translate('editor.wizard.useCase.access.label'),
    question: translate('editor.wizard.useCase.access.question', { route }),
    sections: [
      {
        options: HTTP_ACCESSES.map((access) => ({
          id: access,
          label: translate(`editor.wizard.useCase.access.${access}`),
          description: translate(`editor.wizard.useCase.access.${access}.description`),
          tags: [],
        })),
      },
    ],
    pinned: [],
    filters: [],
    recall: (_told, answer) => translate(`editor.wizard.useCase.access.${answer as HttpAccess}.recall`),
  };
}

function descriptionStep(name: string, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'description',
    label: translate('editor.wizard.useCase.description.label'),
    question: translate('editor.wizard.useCase.description.question', { name }),
    hint: translate('editor.wizard.useCase.description.hint'),
    value: describeName(name),
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.useCase.description.recall', { description: told.trim() }),
  };
}

function checkAnswer(step: string, typed: string, isFree: (name: string) => boolean, translate: Translator): { ok: boolean; message?: string } {
  const refused = (key: MessageKey) => ({ ok: false, message: translate(key) });
  switch (step) {
    case 'name':
      if (!IDENTIFIER.test(typed)) return refused('editor.wizard.useCase.name.invalid');
      return isFree(typed) ? { ok: true } : refused('editor.wizard.useCase.name.taken');
    case 'route':
      return ROUTE.test(typed) ? { ok: true } : refused('editor.wizard.useCase.route.invalid');
    case 'useCasesFile':
      return /^[\w./-]+\.(ts|js|mts|cts)$/.test(typed) ? { ok: true } : refused('editor.wizard.useCase.newFile.invalid');
    default:
      return typed === '' ? refused('editor.wizard.content.required') : { ok: true };
  }
}

/** The code previewed, once the route or the page is known: each line comes with its answer. */
function previewOf(declaration: Shown, project: EditorProject, file: string, files: readonly UseCaseFile[]): string | undefined {
  const [style, blankBeforeExec] = styleFor(project, file, files);
  const unanswered = { access: UNANSWERED as HttpAccess, description: UNANSWERED };
  if (declaration.entry === 'http') return declaration.spec.route === undefined ? undefined : drafted(useCaseSource({ route: '', ...unanswered, ...declaration.spec }, style, blankBeforeExec));
  const { page } = declaration.spec;
  return page === undefined ? undefined : drafted(uiUseCaseSource({ ...unanswered, ...declaration.spec, page }, style));
}

/** The style of the file written to; a new file takes the style of the use cases the project already has. */
function styleFor(project: EditorProject, file: string, files: readonly UseCaseFile[]): [SourceStyle, boolean] {
  const model = sourceOf(project, file) ?? (files[0] === undefined ? '' : project.textOf(files[0].file));
  return [sourceStyleOf(model), blankLineBeforeExec(model)];
}

function sourceOf(project: EditorProject, file: string): string | undefined {
  return project.useCaseSites().some((site) => site.file === file) ? project.textOf(file) : undefined;
}

type Declared = { readonly entry: 'http'; readonly spec: UseCaseSpec } | { readonly entry: 'ui'; readonly spec: UiUseCaseSpec; readonly page: OpenedPage };

function useCaseFileWritten(project: EditorProject, file: string, files: readonly UseCaseFile[], declared: Declared, translate: Translator): FileWritten {
  const before = sourceOf(project, file);
  const imported = addImport(before ?? '', 'UseCases', LIBRARY);
  const head = (declared.entry === 'ui' ? withPageImported(imported, file, declared.page) : imported).trimEnd();
  const [style, blankBeforeExec] = styleFor(project, file, files);
  const declaration = declared.entry === 'http' ? useCaseSource(declared.spec, style, blankBeforeExec) : uiUseCaseSource(declared.spec, style);
  return { uri: uriOf(file), ...(before === undefined ? {} : { before }), after: `${head === '' ? '' : `${head}\n\n`}${declaration}\n`, why: translate('editor.wizard.files.useCase', { name: declared.spec.name }) };
}

function withPageImported(source: string, file: string, page: OpenedPage): string {
  return page.file === file ? source : addImport(source, page.name, specifierFrom(file, page.file, source));
}

/** The name in `performs(`, imported from its file, the object of what its route needs opened: the author stays in the definition. */
function stepsFileWritten(performed: PerformedAt, name: string, file: string, needs: readonly string[], translate: Translator): { readonly file: FileWritten; readonly callLine: number } {
  const called = performedCall(performed.text, performed.range, name, needs);
  const after = addImport(called, name, specifierFrom(performed.file, file, called));
  const importLines = after.split('\n').length - called.split('\n').length;
  return {
    file: { uri: performed.uri, before: performed.text, after, why: translate('editor.wizard.files.performed', { name }) },
    callLine: performed.range.start.line + importLines,
  };
}
