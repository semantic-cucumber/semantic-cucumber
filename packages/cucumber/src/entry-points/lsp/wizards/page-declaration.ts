import fs from 'node:fs';
import path from 'node:path';
import type { Translator } from '../../../i18n';
import { kebabCase, wordsOf } from '../../../authoring/planning/naming';
import { declarationFile } from '../../../authoring/planning/plan';
import { registerInInit } from '../../../authoring/source/registration';
import { indentOfSource } from '../../../authoring/source/source-indent';
import { pageConstant, pageSource, WHOLE_SCREEN_SOURCE } from '../../../authoring/templates/templates';
import type { PageAccess } from '../../../vocabulary/outcome-kind';
import { pageRouteMiswritten } from '../../../vocabulary/route-pattern';
import { scopeSelectorRefusal } from '../../../vocabulary/page-scope';
import type { PageScopeWritten } from '../../../authoring/planning/request';
import type { EditorProject } from '../workspace/editor-project';
import { uriOf } from '../workspace/locations';
import type { FileWritten } from '../workspace/workspace-edits';
import type { WizardOption } from '../protocol';
import type { AskedStep, StepGroup } from './wizard-walk';
import { semanticsDirOf } from './definition/systems/system-declaration';

export const NEW_PAGE = 'new';

const ROUTE_TEXT = /^\S+$/;
const PAGE_STEPS = 4;

/** A page the use case opens first, declared on the way: its constant, its route, its scope, the file it is imported from. */
export interface NewPage {
  readonly name: string;
  readonly route: string;
  readonly scope: PageScopeWritten;
  readonly file: string;
  readonly told: string;
}

export function newPageOption(translate: Translator): WizardOption {
  return { id: NEW_PAGE, label: translate('editor.wizard.useCase.newPage.label'), tags: [] };
}

/** What `generate page` asks, its name, its route then its scope; who may see it is asked apart, once the use case is previewed. */
export function newPageAsked(ask: (step: AskedStep) => string, project: EditorProject, translate: Translator, suffix = ''): NewPage {
  const semanticsDir = semanticsDirOf(project);
  const fileOf = (told: string) => newPageFile(project, told);
  const told = ask({
    kind: 'text',
    id: `pageName${suffix}`,
    label: translate('editor.wizard.useCase.pageName.label'),
    question: translate('editor.wizard.useCase.pageName.question'),
    hint: translate('editor.wizard.useCase.pageName.hint'),
    value: '',
    placeholder: 'statement',
    chips: [],
    multiline: false,
    group: pageGroup(1, suffix, translate),
    recall: (typed) => translate('editor.wizard.useCase.pageName.recall', { page: pageConstant(typed.trim()), file: path.relative(semanticsDir, fileOf(typed.trim())) }),
  }).trim();
  const name = pageConstant(told);
  const route = ask({
    kind: 'text',
    id: `pageRoute${suffix}`,
    label: translate('editor.wizard.useCase.pageRoute.label'),
    question: translate('editor.wizard.useCase.pageRoute.question', { page: name }),
    hint: translate('editor.wizard.useCase.pageRoute.hint'),
    value: `/${kebabCase(told)}`,
    chips: [],
    multiline: false,
    group: pageGroup(2, suffix, translate),
    recall: (typed) => translate('editor.wizard.useCase.pageRoute.recall', { route: typed.trim() }),
  }).trim();
  return { name, route, scope: scopeOfTyped(pageScopeAsked(ask, name, translate, suffix)), file: fileOf(told), told };
}

// Empty, without even an example to accept: a container guessed wrong compiles, and nothing would show it.
function pageScopeAsked(ask: (step: AskedStep) => string, page: string, translate: Translator, suffix: string): string {
  return ask({
      kind: 'text',
      id: `pageScope${suffix}`,
      label: translate('editor.wizard.useCase.pageScope.label'),
      question: translate('editor.wizard.useCase.pageScope.question', { page }),
      hint: translate('editor.wizard.useCase.pageScope.hint'),
      value: '',
      chips: [{ label: translate('editor.wizard.useCase.pageScope.otherwise'), chips: [{ label: WHOLE_SCREEN_SOURCE, title: translate('editor.wizard.useCase.pageScope.wholeScreenTitle') }] }],
      multiline: false,
      group: pageGroup(3, suffix, translate),
      recall: (typed) =>
        scopeOfTyped(typed).wholeScreen === true
          ? translate('editor.wizard.useCase.pageScope.wholeScreenRecall')
          : translate('editor.wizard.useCase.pageScope.recall', { scope: typed.trim() }),
    });
}

/** The scope as typed in the wizard: a CSS selector, or `UI.wholeScreen` offered beside it. */
export function scopeOfTyped(typed: string): PageScopeWritten {
  return typed.trim() === WHOLE_SCREEN_SOURCE ? { wholeScreen: true } : { css: typed.trim() };
}

export function newPageFile(project: EditorProject, told: string): string {
  return declarationFile({ kind: 'page', name: told, route: '', scope: { wholeScreen: true }, access: 'public' }, semanticsDirOf(project));
}

// The menu's order, a signed-in user first as most pages ask; a record, so that no access can be left out of it.
const IN_THE_MENU: Readonly<Record<PageAccess, true>> = { authenticated: true, public: true, restricted: true };
const ACCESSES_ASKED = Object.keys(IN_THE_MENU) as PageAccess[];

/** The page as `generate page` writes it, indented as the project's `init.ts`. */
export function newPageSource(project: EditorProject, told: string, route: string, scope: PageScopeWritten | undefined, access: PageAccess): string {
  const initFile = project.infra?.initFile;
  const init = initFile !== undefined && fs.existsSync(initFile) ? project.textOf(initFile) : undefined;
  return pageSource(told, route, scope, { access }, (init === undefined ? undefined : indentOfSource(init)) ?? '  ');
}

// Who may see a page is the author's to say: a use case played by a signed-in user may well sit on a public page.
export function pageAccessStep(page: string, translate: Translator, suffix = ''): AskedStep {
  return {
    kind: 'choice',
    id: `pageAccess${suffix}`,
    label: translate('editor.wizard.useCase.pageAccess.label'),
    question: translate('editor.wizard.useCase.pageAccess.question', { page }),
    sections: [{ options: ACCESSES_ASKED.map((access) => ({ id: access, label: access, description: translate(`editor.wizard.useCase.pageAccess.${access}`), tags: [] })) }],
    pinned: [],
    filters: [],
    group: pageGroup(4, suffix, translate),
    recall: (_told, answer) => translate(`editor.wizard.useCase.pageAccess.${answer as PageAccess}.recall`),
  };
}

function pageGroup(position: number, suffix: string, translate: Translator): StepGroup {
  return { key: `${NEW_PAGE}${suffix}`, title: translate('editor.wizard.useCase.newPage.heading'), position, count: PAGE_STEPS };
}

/**
 * The page written as `generate page` writes it, with the elements given, and listed in `initSemantics({ pages })` when
 * the call can be read; `unlisted` says what to do when it cannot.
 */
export function newPageWritten(project: EditorProject, page: NewPage, access: PageAccess, translate: Translator, elements: { readonly keys: readonly string[]; readonly added: (source: string) => string } = { keys: [], added: (source) => source }): { readonly files: readonly FileWritten[]; readonly unlisted?: string } {
  const initFile = project.infra?.initFile;
  const init = initFile !== undefined && fs.existsSync(initFile) ? project.textOf(initFile) : undefined;
  const registered = init === undefined ? undefined : registerInInit(init, initFile!, { property: 'pages', entry: page.name, importName: page.name, file: page.file });
  const why = elements.keys.length === 0 ? translate('editor.wizard.files.page', { page: page.name }) : translate('editor.wizard.files.pageWithElements', { page: page.name, elements: elements.keys.join(', ') });
  const files: FileWritten[] = [{ uri: uriOf(page.file), after: elements.added(newPageSource(project, page.told, page.route, page.scope, access)), why }];
  if (registered !== undefined) return { files: [...files, { uri: uriOf(initFile!), before: init!, after: registered, why: translate('editor.wizard.files.pageListed', { page: page.name }) }] };
  return { files, unlisted: translate('editor.wizard.useCase.newPage.toList', { page: page.name, file: path.relative(project.displayRoot, page.file) }) };
}

export function newPageCheck(project: EditorProject, step: string, typed: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  switch (step.replace(/\d+$/, '')) {
    case 'pageName': {
      if (wordsOf(typed).length === 0) return { ok: false, message: translate('editor.wizard.useCase.pageName.invalid') };
      const declared = project.screens().find((screen) => screen.variable === pageConstant(typed));
      return declared === undefined ? { ok: true } : { ok: false, message: translate('editor.wizard.useCase.pageName.taken', { page: declared.variable, file: path.relative(project.displayRoot, declared.file) }) };
    }
    case 'pageRoute':
      if (!ROUTE_TEXT.test(typed)) return { ok: false, message: translate('editor.wizard.useCase.pageRoute.invalid') };
      return routeWrittenCheck(typed, translate);
    case 'pageScope':
      return scopeWrittenCheck(typed, translate);
    default:
      return undefined;
  }
}

function routeWrittenCheck(typed: string, translate: Translator): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  const miswritten = pageRouteMiswritten(typed);
  if (miswritten === undefined) return { ok: true };
  const corrected = miswritten.corrected;
  if (corrected === undefined) return { ok: false, message: translate('editor.wizard.useCase.pageRoute.invalid') };
  return { ok: false, message: translate(miswritten.declaresAQuery === true ? 'editor.wizard.useCase.pageRoute.query' : 'editor.wizard.useCase.pageRoute.fromSlash', { corrected }) };
}

function scopeWrittenCheck(typed: string, translate: Translator): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  if (typed.trim() === WHOLE_SCREEN_SOURCE) return { ok: true };
  const refusal = scopeSelectorRefusal(typed);
  if (refusal === undefined) return { ok: true };
  return { ok: false, message: refusal.reason === 'blank' ? translate('editor.wizard.useCase.pageScope.required') : translate('editor.wizard.useCase.pageScope.notBrowserCss', { syntax: refusal.syntax }) };
}
