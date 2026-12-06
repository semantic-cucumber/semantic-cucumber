import type { Translator } from '../../../i18n';
import path from 'node:path';
import { pageConstant } from '../../../authoring/templates/templates';
import type { PageAccess } from '../../../vocabulary/outcome-kind';
import type { EditorProject } from '../workspace/editor-project';
import { Pending, sketching, type AskedStep, type Sketch } from './wizard-walk';
import { newPageFile, newPageSource, scopeOfTyped } from './page-declaration';
import { drafted, UNANSWERED } from './draft-source';
import { draftElement, elementAdded } from './element-declaration';
import type { ScreenUse } from './definition/screen-target';

/**
 * The questions of a page or an element declared on the way, each showing the page as the answers given so far leave
 * it, each answer bringing its line: four or five answers are not given blind.
 */
export function draftingPage(ask: (step: AskedStep) => string, project: EditorProject, page: { readonly name: string; readonly file: string } | undefined, use: ScreenUse, suffix: string, translate: Translator): (step: AskedStep) => string {
  const answers = new Map<string, string>();
  const remembering = (step: AskedStep) => {
    try {
      const answer = ask(step);
      answers.set(step.id, answer.trim());
      return answer;
    } catch (pending) {
      if (pending instanceof Pending && pending.typed !== undefined) answers.set(step.id, pending.typed.trim());
      throw pending;
    }
  };
  return sketching(remembering, () => (page === undefined ? newPageDraft(project, answers, use, suffix, translate) : elementDraft(project, page, answers, use, suffix, translate)));
}

function newPageDraft(project: EditorProject, answers: ReadonlyMap<string, string>, use: ScreenUse, suffix: string, translate: Translator): Sketch {
  const told = answers.get(`pageName${suffix}`);
  if (told === undefined) return {};
  const route = answers.get(`pageRoute${suffix}`) ?? UNANSWERED;
  const scope = answers.get(`pageScope${suffix}`);
  const access = (answers.get(`pageAccess${suffix}`) ?? UNANSWERED) as PageAccess;
  const source = newPageSource(project, told, route, scope === undefined ? undefined : scopeOfTyped(scope), access);
  return { preview: { title: translate('editor.wizard.preview.page'), file: path.relative(project.displayRoot, newPageFile(project, told)), code: drafted(withDraftElement(source, pageConstant(told), answers, use, suffix)) } };
}

function elementDraft(project: EditorProject, page: { readonly name: string; readonly file: string }, answers: ReadonlyMap<string, string>, use: ScreenUse, suffix: string, translate: Translator): Sketch {
  return { preview: { title: translate('editor.wizard.preview.page'), file: path.relative(project.displayRoot, page.file), code: drafted(withDraftElement(project.textOf(page.file), page.name, answers, use, suffix)) } };
}

function withDraftElement(source: string, page: string, answers: ReadonlyMap<string, string>, use: ScreenUse, suffix: string): string {
  const element = draftElement(answers, use, suffix);
  return element === undefined ? source : (elementAdded(source, page, element) ?? source);
}
