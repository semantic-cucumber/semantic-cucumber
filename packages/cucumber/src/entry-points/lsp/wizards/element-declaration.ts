import type { Translator } from '../../../i18n';
import { addImport, appendEntry, propertyOpening } from '../../../authoring/source/source-edits';
import type { PageAccess } from '../../../vocabulary/outcome-kind';
import type { EditorProject } from '../workspace/editor-project';
import { uriOf } from '../workspace/locations';
import type { WizardOption } from '../protocol';
import type { FileWritten } from '../workspace/workspace-edits';
import { optionWithValue, type WizardAnswers, type AskedStep, type StepGroup } from './wizard-walk';
import { kebabCase } from '../../../authoring/planning/naming';
import { COMPONENT_WRITTEN, LOCATOR_WRITTEN, PAGE_SPELLING } from '../../../vocabulary/page-spelling';
import { newPageWritten, NEW_PAGE, type NewPage } from './page-declaration';
import type { ScreenUse } from './definition/screen-target';

export const NEW_ELEMENT = ':newElement';

const LIBRARY = '@semantic-cucumber/cucumber';
const KEY = /^[A-Za-z_$][\w$]*$/;

type Factory = 'toaster' | 'element' | 'list' | 'table' | 'alert' | 'section' | 'dialog' | 'button' | 'link' | 'textbox' | 'checkbox' | 'radioGroup';
type Finder = 'testId' | 'css' | 'text';

// What each check reads, as the library types it: any element of a page appears, a gesture reaches a button or a link,
// and a refusal hides or disables only what a gesture reaches.
const FACTORIES: Readonly<Record<ScreenUse, readonly Factory[]>> = {
  appears: ['toaster', 'alert', 'dialog', 'element', 'list', 'table', 'section'],
  shown: ['element', 'list', 'table', 'alert', 'section', 'dialog', 'textbox', 'checkbox', 'radioGroup'],
  gone: ['toaster', 'element', 'alert', 'section', 'dialog'],
  hides: ['button', 'link'],
  disables: ['button', 'link'],
  notifiedBy: ['toaster', 'alert', 'dialog', 'element'],
};
// A button or a link is found by the name it shows, a textbox or a checkbox by its label, a radio group by its name,
// every other element by a locator.
const NAMED: readonly Factory[] = ['button', 'link', 'textbox', 'checkbox', 'radioGroup'];
// A toaster is watched from inside the page and a list's locator finds its rows: neither is found by a text.
const FINDERS_BY_STRUCTURE: readonly Finder[] = ['testId', 'css'];
const FINDERS: readonly Finder[] = ['testId', 'css', 'text'];

/** An element declared on the way: its key and its declaration. */
export interface NewElement {
  readonly key: string;
  readonly code: string;
}

/** A page or an element a Then reads, declared on the way. */
export interface ScreenDeclared {
  readonly page: { readonly name: string; readonly file: string };
  readonly newPage?: { readonly page: NewPage; readonly access: PageAccess };
  readonly element?: NewElement;
}

/** Its key, what it is among what the check reads, then how it is found: the name it shows, for what a gesture reaches. */
export function newElementAsked(ask: (step: AskedStep) => string, page: string, use: ScreenUse, suffix: string, translate: Translator): NewElement {
  const factories = FACTORIES[use];
  const group = (position: number, count: number): StepGroup => ({ key: `newElement${suffix}`, title: translate('editor.wizard.definition.newElement.heading'), position, count });
  const kindAsked = factories.length > 1 ? 1 : 0;
  const text = (id: 'elementKey' | 'elementName', question: string, position: number, count: number, recall: (told: string) => string): AskedStep => ({
    kind: 'text',
    id: `${id}${suffix}`,
    label: translate(`editor.wizard.definition.newElement.${id}.label`),
    question,
    hint: translate(`editor.wizard.definition.newElement.${id}.hint`),
    value: '',
    chips: [],
    multiline: false,
    group: group(position, count),
    recall: (told) => recall(told.trim()),
  });
  const key = ask(text('elementKey', translate('editor.wizard.definition.newElement.elementKey.question', { page }), 1, 2 + kindAsked, (told) => translate('editor.wizard.definition.newElement.elementKey.recall', { key: told }))).trim();
  const factory = kindAsked === 0 ? factories[0]! : (ask(kindStep(key, factories, suffix, group(2, 2 + kindAsked), translate)) as Factory);
  if (NAMED.includes(factory)) {
    const name = ask(text('elementName', translate('editor.wizard.definition.newElement.elementName.question', { key }), 2 + kindAsked, 2 + kindAsked, (told) => translate('editor.wizard.definition.newElement.elementName.recall', { name: told }))).trim();
    return { key, code: namedCode(factory, name) };
  }
  const finders = factory === 'toaster' || factory === 'list' ? FINDERS_BY_STRUCTURE : FINDERS;
  const found = optionWithValue(ask({
    kind: 'choice',
    id: `elementFinder${suffix}`,
    label: translate('editor.wizard.definition.newElement.elementFinder.label'),
    question: translate('editor.wizard.definition.newElement.elementFinder.question', { key }),
    sections: [{ options: finders.map((candidate) => ({ id: candidate, label: `${LOCATOR_WRITTEN}${candidate}`, description: translate(`editor.wizard.definition.newElement.finder.${candidate}`), input: locatorInput(candidate, key, translate), tags: [] })) }],
    pinned: [],
    filters: [],
    group: group(2 + kindAsked, 2 + kindAsked),
    recall: (_told, answer) => {
      const { id, value } = optionWithValue(answer);
      return translate('editor.wizard.definition.newElement.elementLocator.recall', { locator: locatorCode(id as Finder, value) });
    },
  }));
  return { key, code: `${COMPONENT_WRITTEN}${factory}(${locatorCode(found.id as Finder, found.value)})` };
}

// A test id is proposed from the key, a value to confirm; a CSS selector takes too many forms to propose one.
function locatorInput(finder: Finder, key: string, translate: Translator): NonNullable<WizardOption['input']> {
  const placeholder = translate(`editor.wizard.definition.newElement.locator.${finder}`, { key });
  if (finder === 'testId') return { value: kebabCase(key), placeholder };
  if (finder === 'text') return { value: '', placeholder };
  const examples = { id: `#${key}`, class: `.${key}`, attribute: `[name="${key}"]` } as const;
  const chips = (['id', 'class', 'attribute'] as const).map((form) => ({ label: examples[form], title: translate(`editor.wizard.definition.newElement.cssForm.${form}`) }));
  return { value: '', placeholder, chips };
}

const UNANSWERED = '…';

/** The element as its declaration stands, by the answers given so far: what is not answered yet reads `…`. */
export function draftElement(answers: ReadonlyMap<string, string>, use: ScreenUse, suffix: string): NewElement | undefined {
  const key = answers.get(`elementKey${suffix}`);
  if (key === undefined) return undefined;
  const factories = FACTORIES[use];
  const factory = (answers.get(`elementKind${suffix}`) ?? (factories.length === 1 ? factories[0] : undefined)) as Factory | undefined;
  if (factory === undefined) return { key, code: `${COMPONENT_WRITTEN}${UNANSWERED}` };
  if (NAMED.includes(factory)) {
    const name = answers.get(`elementName${suffix}`);
    return { key, code: name === undefined ? `${COMPONENT_WRITTEN}${factory}(${UNANSWERED})` : namedCode(factory, name) };
  }
  const answered = answers.get(`elementFinder${suffix}`);
  const found = answered === undefined ? undefined : optionWithValue(answered);
  const locator = found === undefined ? UNANSWERED : locatorCode(found.id as Finder, found.value);
  return { key, code: `${COMPONENT_WRITTEN}${factory}(${locator})` };
}

function namedCode(factory: Factory, name: string): string {
  return `${COMPONENT_WRITTEN}${factory}(${quoted(name)})`;
}

function locatorCode(finder: Finder, value: string): string {
  return `${LOCATOR_WRITTEN}${finder}(${quoted(value)})`;
}

function kindStep(key: string, factories: readonly Factory[], suffix: string, group: StepGroup, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `elementKind${suffix}`,
    label: translate('editor.wizard.definition.newElement.elementKind.label'),
    question: translate('editor.wizard.definition.newElement.elementKind.question', { key }),
    sections: [{ options: factories.map((factory) => ({ id: factory, label: `${COMPONENT_WRITTEN}${factory}`, description: translate(`editor.wizard.definition.newElement.kind.${factory}`), tags: [] })) }],
    pinned: [],
    filters: [],
    group,
    recall: (_told, answer) => translate(`editor.wizard.definition.newElement.kind.${answer as Factory}`),
  };
}

function quoted(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** The element listed in the `elements` of its page, `UI` imported; `undefined` when the call is not found. */
export function elementAdded(source: string, page: string, element: NewElement): string | undefined {
  const call = new RegExp(String.raw`\b${page}\s*=\s*${PAGE_SPELLING}(?:page|layout)\s*\(\s*\{`, 'u').exec(source);
  if (call === null) return undefined;
  const options = call.index + call[0].length - 1;
  const listing = propertyOpening(source, options, 'elements', '{');
  const entry = `${element.key}: ${element.code}`;
  const added = listing === undefined ? appendEntry(source, options, `elements: { ${entry} }`) : appendEntry(source, listing, entry);
  if (added === undefined) return undefined;
  return addImport(added, 'UI', LIBRARY);
}

/** What declaring the pages and elements a Then reads writes, a page file edited once whatever it gains. */
export function screenDeclarationsWritten(project: EditorProject, declared: readonly ScreenDeclared[], translate: Translator): { readonly files: readonly FileWritten[]; readonly unlisted: readonly string[] } {
  const files: FileWritten[] = [];
  const unlisted: string[] = [];
  for (const file of new Set(declared.map((declaration) => declaration.page.file))) {
    const onFile = declared.filter((declaration) => declaration.page.file === file);
    const page = onFile[0]!.page.name;
    const elements = onFile.flatMap((declaration) => (declaration.element === undefined ? [] : [declaration.element]));
    const keys = elements.map((element) => element.key);
    const added = (source: string) => elements.reduce((written, element) => elementAdded(written, page, element) ?? written, source);
    const created = onFile.find((declaration) => declaration.newPage !== undefined)?.newPage;
    if (created !== undefined) {
      const written = newPageWritten(project, created.page, created.access, translate, { keys, added });
      files.push(...written.files);
      if (written.unlisted !== undefined) unlisted.push(written.unlisted);
    } else {
      const before = project.textOf(file);
      files.push({ uri: uriOf(file), before, after: added(before), why: translate('editor.wizard.files.elementsAdded', { elements: keys.join(', '), page }) });
    }
  }
  return { files, unlisted };
}

/** A key the code can use, that the page chosen does not hold yet. */
export function newElementCheck(project: EditorProject, step: string, typed: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } | undefined {
  if (/^elementFinder\d*$/.test(step)) return optionWithValue(typed).value === '' ? { ok: false, message: translate('editor.wizard.content.required') } : { ok: true };
  const asked = /^elementKey(\d*)$/.exec(step);
  if (asked === null) return undefined;
  if (!KEY.test(typed)) return { ok: false, message: translate('editor.wizard.definition.newElement.elementKey.invalid') };
  const page = new Map(answers).get(`page${asked[1]}`);
  if (page === undefined || page === NEW_PAGE) return { ok: true };
  const screen = project.screens().find((candidate) => candidate.variable === page);
  const held = screen !== undefined && [...screen.regions, ...screen.targets].some((element) => element.key === typed);
  return held ? { ok: false, message: translate('editor.wizard.definition.newElement.elementKey.taken', { page, key: typed }) } : { ok: true };
}
