import { COMPONENT_WRITTEN } from '../../../../vocabulary/page-spelling';
import type { Translator } from '../../../../i18n';
import type { DefinitionTarget } from '../../../../authoring/templates/definition-source';
import type { EditorProject } from '../../workspace/editor-project';
import type { WizardOption } from '../../protocol';
import type { AskedStep } from '../wizard-walk';
import { NEW_PAGE, newPageAsked, newPageOption, pageAccessStep } from '../page-declaration';
import { NEW_ELEMENT, newElementAsked, type NewElement, type ScreenDeclared } from '../element-declaration';
import { draftingPage } from '../screen-draft';
import type { PageAccess } from '../../../../vocabulary/outcome-kind';
import { readsAsJournal } from '../../../../analysis/declarations/pages';

// Ids no key of a page can be, a locator may be named page or newElement.
const WHOLE_PAGE = ':page';
const BROWSER = 'Browser';
const BROWSER_STATES = ['route', 'localStorage', 'sessionStorage', 'cookies'] as const;
const TOASTER = 'TOASTER';
const ELSEWHERE = 'elsewhere';

type Screen = ReturnType<EditorProject['screens']>[number];

/**
 * What is read on the screen: what a toaster caught during the action, what an element holds after it, what a refusal
 * hides or disables, or what notifies it — the page itself too.
 */
export type ScreenUse = 'appears' | 'shown' | 'gone' | 'hides' | 'disables' | 'notifiedBy';

/** What declares the page read: its file, or the library for the browser itself. */
export type ScreenSource = { readonly name: string; readonly file: string } | { readonly name: string; readonly library: true };

/** A page or layout, then one of its elements: what a Then reads on the screen of a front, its page imported. */
export interface ScreenTarget extends DefinitionTarget {
  readonly page: ScreenSource;
  readonly declares?: ScreenDeclared;
  /** A message read as it stands when checked, not kept as it showed up: what appears is what it did not show at the start. */
  readonly readAsState?: true;
  /** What the front keeps, a key or a store of a system imported as a page is: read by `.holdsIn`, never `.shown`. */
  readonly kept?: true;
}

/** What a front keeps, offered beside the pages to a state asked by its name, with the target each leads to. */
export interface KeptOffer {
  readonly options: readonly WizardOption[];
  readonly targetOf: (variable: string) => ScreenTarget;
}

/** What tells the user something: a toast, and a dialog or an alert, whichever way they are read. */
const MESSAGE_KINDS: Readonly<Record<string, string | undefined>> = { TOASTER: undefined, DIALOG: 'dialog', ALERT: 'alert' };

export function screenTargetAsked(ask: (step: AskedStep) => string, project: EditorProject, use: ScreenUse, index: number, translate: Translator, only?: 'browser' | 'page', kept?: KeptOffer): ScreenTarget {
  const suffix = index === 1 ? '' : String(index);
  if (only === 'browser') return browserTarget(ask, suffix, translate);
  const screens = [...project.screens()].sort((left, right) => left.variable.localeCompare(right.variable));
  const holding = screens.filter((screen) => elementsOf(screen, use, translate).length > 0);
  const others = screens.filter((screen) => !holding.includes(screen));
  const option = (screen: Screen) => ({ id: screen.variable, label: screen.variable, description: screen.route ?? screen.description ?? '', tags: [] });
  const browser = use === 'shown' && only === undefined ? [{ id: BROWSER, label: BROWSER, description: translate('editor.wizard.definition.screen.browser'), tags: [] }] : [];
  const chosen = ask({
    kind: 'choice',
    id: `page${suffix}`,
    label: translate('editor.wizard.definition.screen.page.label'),
    question: translate('editor.wizard.definition.screen.page.question'),
    sections: [
      { options: [...browser, ...holding.map(option)] },
      ...(others.length === 0 ? [] : [{ label: translate('editor.wizard.definition.screen.page.others'), options: others.map(option) }]),
      ...(kept === undefined || kept.options.length === 0 ? [] : [{ label: translate('editor.wizard.definition.screen.page.kept'), options: [...kept.options] }]),
    ],
    pinned: [newPageOption(translate)],
    filters: [],
    recall: (told, answer) => (answer === NEW_PAGE ? translate('editor.wizard.definition.screen.page.newRecall') : translate('editor.wizard.definition.screen.page.recall', { page: told })),
  });
  if (chosen === NEW_PAGE) {
    const drafting = draftingPage(ask, project, undefined, use, suffix, translate);
    const created = newPageAsked(drafting, project, translate, suffix);
    const access = drafting(pageAccessStep(created.name, translate, suffix)) as PageAccess;
    const page = { name: created.name, file: created.file };
    return declaredTarget(page, newElementAsked(drafting, page.name, use, suffix, translate), { page, newPage: { page: created, access } }, use);
  }
  if (kept?.options.some((candidate) => candidate.id === chosen)) return kept.targetOf(chosen);
  const screen = screens.find((candidate) => candidate.variable === chosen);
  if (screen === undefined) return browserTarget(ask, suffix, translate);
  const page = { name: screen.variable, file: screen.file };
  const offered = elementsOf(screen, use, translate);
  const element =
    offered.length === 0
      ? NEW_ELEMENT
      : ask({
          kind: 'choice',
          id: `element${suffix}`,
          label: translate('editor.wizard.definition.screen.element.label'),
          question: translate('editor.wizard.definition.screen.element.question', { page: chosen }),
          sections: [{ options: offered }],
          pinned: [{ id: NEW_ELEMENT, label: translate('editor.wizard.definition.screen.element.new'), tags: [] }],
          filters: [],
          recall: (told, answer) => elementRecall(told, answer, translate),
        });
  if (element === NEW_ELEMENT) return declaredTarget(page, newElementAsked(draftingPage(ask, project, page, use, suffix, translate), page.name, use, suffix, translate), { page }, use);
  if (element === WHOLE_PAGE) return { expression: page.name, parameter: 'page', isOperation: false, page };
  return { expression: `${page.name}.${element}`, parameter: element.split('.')[0]!, isOperation: false, page };
}

/** What a gesture is the point of: what a refusal hides or disables, besides the page's locators. */
const ACTION_KINDS: readonly string[] = ['BUTTON', 'LINK'];

// What went away is read on what a toaster shows now, never on its journal, which keeps the toast that left.
function declaredTarget(page: { readonly name: string; readonly file: string }, element: NewElement, declared: Omit<ScreenDeclared, 'element'>, use: ScreenUse): ScreenTarget {
  const visible = use === 'gone' && element.code.startsWith(`${COMPONENT_WRITTEN}toaster(`) ? '.visible' : '';
  return { expression: `${page.name}.${element.key}${visible}`, parameter: element.key, isOperation: false, page, declares: { ...declared, element } };
}

/** What appears, and whether it is a message: a message's content is what it says, another element's what it shows. */
export interface AppearingTarget {
  readonly target: ScreenTarget;
  readonly message: boolean;
}

/**
 * What appears: the messages of every page in one question, then their other elements, the page and the element together;
 * elsewhere, or none declared, the page then its element.
 */
export function appearingTargetAsked(ask: (step: AskedStep) => string, project: EditorProject, index: number, translate: Translator): AppearingTarget {
  const suffix = index === 1 ? '' : String(index);
  const places = [...project.screens()]
    .sort((left, right) => left.variable.localeCompare(right.variable))
    .flatMap((screen) => screen.regions.filter((region) => !ACTION_KINDS.includes(region.kind)).map((region) => ({ screen, key: region.key, region, message: region.kind in MESSAGE_KINDS })));
  const elsewhere = (): AppearingTarget => {
    const target = screenTargetAsked(ask, project, 'appears', index, translate);
    return { target, message: isMessage(project, target) };
  };
  if (places.length === 0) return elsewhere();
  const option = ({ screen, key, region, message }: (typeof places)[number]) => {
    const kind = MESSAGE_KINDS[region.kind];
    const label = !message ? `${screen.variable} · ${key}` : kind === undefined ? `${screen.variable} · ${key}` : `${screen.variable} · ${key} (${kind})`;
    const description = !message ? region.kind : readsAsJournal(region) ? (screen.route ?? screen.description ?? '') : translate('editor.wizard.definition.message.readAsItStands');
    return { id: `${screen.variable}.${key}`, label, description, tags: [] };
  };
  const messages = places.filter((place) => place.message);
  const others = places.filter((place) => !place.message);
  const chosen = ask({
    kind: 'choice',
    id: `message${suffix}`,
    label: translate('editor.wizard.definition.message.label'),
    question: translate('editor.wizard.definition.message.question'),
    sections: [
      ...(messages.length === 0 ? [] : [{ label: translate('editor.wizard.definition.message.messages'), options: messages.map(option) }]),
      ...(others.length === 0 ? [] : [{ label: translate('editor.wizard.definition.message.others'), options: others.map(option) }]),
    ],
    pinned: [{ id: ELSEWHERE, label: translate('editor.wizard.definition.message.elsewhere'), tags: [] }],
    filters: [],
    recall: (told, answer) => {
      if (answer === ELSEWHERE) return '';
      const message = messages.some(({ screen, key }) => `${screen.variable}.${key}` === answer);
      return translate(message ? 'editor.wizard.definition.message.recall' : 'editor.wizard.definition.message.elementRecall', { place: told });
    },
  });
  const place = places.find(({ screen, key }) => `${screen.variable}.${key}` === chosen);
  if (place === undefined) return elsewhere();
  const readAsItStands = !place.message || !readsAsJournal(place.region);
  const target = { expression: chosen, parameter: place.key, isOperation: false, page: { name: place.screen.variable, file: place.screen.file }, ...(readAsItStands ? { readAsState: true as const } : {}) };
  return { target, message: place.message };
}

// A message declared on the way is one by its factory; one chosen on its page, by the kind of its region.
function isMessage(project: EditorProject, target: ScreenTarget): boolean {
  const declared = target.declares?.element?.code;
  if (declared !== undefined) return ['toaster', 'alert', 'dialog'].some((factory) => declared.startsWith(`${COMPONENT_WRITTEN}${factory}(`));
  const screen = project.screens().find((candidate) => candidate.variable === target.page.name);
  return screen?.regions.some((region) => `${screen.variable}.${region.key}` === target.expression && region.kind in MESSAGE_KINDS) ?? false;
}

function browserTarget(ask: (step: AskedStep) => string, suffix: string, translate: Translator): ScreenTarget {
  const state = ask({
    kind: 'choice',
    id: `element${suffix}`,
    label: translate('editor.wizard.definition.screen.element.label'),
    question: translate('editor.wizard.definition.screen.element.question', { page: BROWSER }),
    sections: [{ options: browserStates(translate) }],
    pinned: [],
    filters: [],
    recall: (told, answer) => elementRecall(told, answer, translate),
  });
  return { expression: `${BROWSER}.${state}`, parameter: state, isOperation: false, page: { name: BROWSER, library: true } };
}

function elementRecall(told: string, answer: string, translate: Translator): string {
  if (answer === WHOLE_PAGE) return translate('editor.wizard.definition.screen.element.wholeRecall');
  if (answer === NEW_ELEMENT) return translate('editor.wizard.definition.screen.element.newRecall');
  return translate('editor.wizard.definition.screen.element.recall', { element: told });
}

/**
 * A toaster's journal is what a message that appears is read in; any other element is read as it is now, by `.shown`.
 * What disappears may be either. A refusal hides or disables what a gesture reaches, nothing else, and a notice may be
 * the page a refusal lands on.
 */
function elementsOf(screen: Screen, use: ScreenUse, translate: Translator): WizardOption[] {
  const option = (key: string, description: string) => ({ id: key, label: key, description, tags: [] });
  const caught = screen.regions.filter((region) => region.kind === TOASTER).map((region) => option(region.key, region.kind));
  const current = screen.regions.filter((region) => region.kind !== TOASTER).map((region) => option(region.key, region.kind));
  // A button or a link appears with its page: what appears, goes away or tells a refusal is another element.
  const told = current.filter((element) => !ACTION_KINDS.includes(element.description));
  // The action of a row is reached through the row its fields name, which no answer here says.
  const reached = [
    ...screen.regions.filter((region) => ACTION_KINDS.includes(region.kind)).map((region) => option(region.key, region.kind.toLowerCase())),
    ...screen.targets.filter((target) => !target.key.includes('.')).map((target) => option(target.key, target.type ?? '')),
  ];
  switch (use) {
    case 'appears':
    case 'gone':
      return [...caught, ...told];
    case 'shown':
      return current;
    case 'hides':
    case 'disables':
      return reached;
    case 'notifiedBy':
      return [{ id: WHOLE_PAGE, label: screen.variable, description: translate('editor.wizard.definition.screen.element.whole'), tags: [] }, ...caught, ...told];
  }
}

function browserStates(translate: Translator): WizardOption[] {
  return BROWSER_STATES.map((state) => ({ id: state, label: state, description: translate(`editor.wizard.definition.screen.browser.${state}`), tags: [] }));
}
