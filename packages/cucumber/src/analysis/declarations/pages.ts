import { PAGE_ACCESSES, type PageAccess } from '../../vocabulary/outcome-kind';
import { pageRouteMiswritten } from '../../vocabulary/route-pattern';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { balanced, IDENT } from './actions';
import { blankComments, blankEveryComment, callArguments, lineAt, objectEntries } from '../sources/source-text';
import { readConstantValues } from '../sources/constant-values';
import type { SourceLocation } from './families';
import { plainCss } from '../../vocabulary/plain-css';
import { COMPONENT_SPELLING, COMPONENT_WRITTEN, factoryNameOf, LOCATOR_SPELLING, longSpellingOf, PAGE_SPELLING, writtenAsComponent, writtenAsLocator } from '../../vocabulary/page-spelling';
import { argumentsOf, literalOnly, readLocator, type ReadString } from '../sources/written-locators';

/** An element a page declares: `key: UI.components.list(…)`, a button and a link included. */
export interface PageRegion {
  readonly key: string;
  /** The kind, named by the factory: `UI.components.list` → `LIST`. */
  readonly kind: string;
  readonly description?: string;
  /** The CSS selector, when the region is located by CSS or a test id — what the report can find on a capture. */
  readonly selector?: string;
  /** The region as a locator, when written with literals — what a gesture on it records (a dropdown, tabs, a menu). */
  readonly serialized?: Adapters.SerializedLocator;
  /** The role of the choices of a tab bar or a menu, as `actor.choose` clicks them: `tab: 'link'`, a tab or a menu entry by default. */
  readonly choiceRole?: string;
  /** A dialog's actions, looked up inside it: the element a click on means « confirm » or « dismiss ». A name is its button. */
  readonly confirm?: Adapters.SerializedLocator;
  readonly dismiss?: Adapters.SerializedLocator;
  /** The dialog's actions as written, when the analysis cannot read them without running. */
  readonly unreadActions?: Readonly<Partial<Record<DialogAction, string>>>;
  /** How it is read, when its declaration says it; left out, a toaster is a journal and any other region a state. */
  readonly read?: 'journal' | 'state';
  /** The locator as written, when the analysis cannot read it without running. */
  readonly unread?: string;
  /** A button, a link, a textbox, a checkbox or a radio group as written, `UI.components.button('Pay')`: what the report shows of an element acted on. */
  readonly locator?: string;
}

export type DialogAction = 'confirm' | 'dismiss';

const DIALOG_ACTIONS: readonly DialogAction[] = ['confirm', 'dismiss'];

/** A journal keeps what showed up during the When, gone since or not; a state is read as it stands when checked. */
export function readsAsJournal(region: PageRegion): boolean {
  return (region.read ?? (region.kind === 'TOASTER' ? 'journal' : 'state')) === 'journal';
}

/** A locator a gesture acts on, `key: UI.by.testId(…)`, or the action of a list row; kept as the locator source text. */
export interface PageTarget {
  readonly key: string;
  readonly locator: string;
  /** The same locator as data, when written with literals — what a run's gesture records it as. */
  readonly serialized?: Adapters.SerializedLocator;
  /** What the target is, when the declaration says it: `button`, `link`, or the role of `UI.by.role`. */
  readonly type?: string;
}

/** The locators of a page the analysis could not read: the report cannot tie a gesture or a capture to them. */
export function unreadLocatorsOf(page: PageDeclaration): { readonly element: string; readonly expression: string }[] {
  return [
    ...page.regions.flatMap((region) => (region.unread === undefined ? [] : [{ element: `${page.variable}.${region.key}`, expression: region.unread }])),
    ...page.regions.flatMap((region) =>
      Object.entries(region.unreadActions ?? {}).map(([action, expression]) => ({ element: `${page.variable}.${region.key}.${action}`, expression })),
    ),
    ...page.targets.flatMap((target) => (target.serialized === undefined ? [{ element: `${page.variable}.${target.key}`, expression: target.locator }] : [])),
  ];
}

/** The kind each `UI.components.` factory declares. */
const FACTORY_KIND: Readonly<Record<string, string>> = {
  toaster: 'TOASTER',
  dialog: 'DIALOG',
  list: 'LIST',
  table: 'TABLE',
  alert: 'ALERT',
  tooltip: 'TOOLTIP',
  section: 'SECTION',
  element: 'ELEMENT',
  dropdown: 'DROPDOWN',
  tabs: 'TABS',
  menu: 'MENU',
  disclosure: 'DISCLOSURE',
  button: 'BUTTON',
  link: 'LINK',
  textbox: 'TEXTBOX',
  checkbox: 'CHECKBOX',
  radioGroup: 'RADIOGROUP',
};

/** The role a name designates in each factory — `UI.components.dialog('Nouvelle tâche')` is the dialog of that name. */
const FACTORY_NAME_ROLE: Readonly<Record<string, string>> = {
  dialog: 'dialog',
  table: 'table',
  alert: 'alert',
  tooltip: 'tooltip',
  section: 'region',
  tabs: 'tablist',
  menu: 'button',
  disclosure: 'button',
  button: 'button',
  link: 'link',
  radioGroup: 'radiogroup',
};

/** A page as the corpus declares it with `UI.page` or `UI.layout`, read without running it. */
export interface PageDeclaration {
  readonly variable: string;
  readonly kind: 'page' | 'layout';
  /** Absent on a layout, which lives on every route. */
  readonly route?: string;
  /** The line of the file its route is written on, when the analysis reads it. */
  readonly routeLine?: number;
  readonly description?: string;
  /** The `PageRole` as written, `CONTENT` when omitted. */
  readonly role: string;
  /** Who may see it, as written; absent on a page a refusal lands on, and on the layout. */
  readonly access?: PageAccess;
  readonly regions: readonly PageRegion[];
  readonly targets: readonly PageTarget[];
}

// Followed as the access of a use case is: one way to read a constant, not two.
function stringsOf(source: string, location: SourceLocation | undefined): ReadString {
  if (location === undefined) return literalOnly;
  return (expression) => {
    const reading = readConstantValues(expression.trim(), location.file, source, location.sources);
    return reading.kind === 'values' && reading.values.length === 1 ? reading.values[0] : undefined;
  };
}

// A page read as the member of an object (`pages.Cart`) is declared under its last segment.
export function pageVariableOf(written: string): string {
  return written.split('.').at(-1) ?? written;
}

/** The pages whose route the run would refuse, not being written from its first `/`, with the route to write. */
export function miswrittenPageRoutesOf(pages: readonly PageDeclaration[]): { readonly line: number; readonly page: string; readonly route: string; readonly corrected?: string; readonly declaresAQuery?: true }[] {
  return pages.flatMap((page) => {
    if (page.kind !== 'page' || page.route === undefined || page.routeLine === undefined) return [];
    const miswritten = pageRouteMiswritten(page.route);
    if (miswritten === undefined) return [];
    return [{ line: page.routeLine, page: page.variable, route: page.route, ...miswritten }];
  });
}

/** Every `const X = UI.page|layout({ … })` of a source; with its location, its locators read through constants. */
export function readPages(source: string, location?: SourceLocation): PageDeclaration[] {
  const read = stringsOf(source, location);
  const content = blankComments(source);
  const pageDeclaration = new RegExp(
    String.raw`\b(?:const|let|var)\s+(${IDENT})\s*=\s*${PAGE_SPELLING}(layout|page)\s*\(\s*\{`,
    'gu',
  );
  const pages: PageDeclaration[] = [];

  let match: RegExpExecArray | null;
  while ((match = pageDeclaration.exec(content)) !== null) {
    const variable = match[1];
    const body = balanced(content, pageDeclaration.lastIndex - 1);
    if (variable === undefined || body === undefined) continue;

    // Only the page's own fields: an element's `description` must not pass for the page's.
    const ownFields = blankNestedBlocks(body);
    const routeField = stringFieldAt(ownFields, 'route');
    const description = stringField(ownFields, 'description');
    const access = PAGE_ACCESSES.find((candidate) => candidate === stringField(ownFields, 'access'));
    pages.push({
      variable,
      kind: match[2] as 'page' | 'layout',
      ...(routeField === undefined ? {} : { route: routeField.value, routeLine: lineAt(content, pageDeclaration.lastIndex + routeField.index) }),
      ...(description === undefined ? {} : { description }),
      role: /\brole\s*:\s*PageRole\.([A-Z_]+)/u.exec(ownFields)?.[1] ?? 'CONTENT',
      ...(access === undefined ? {} : { access }),
      regions: regionsOf(body, read),
      targets: targetsOf(body, read),
    });
  }

  return pages;
}

function regionsOf(pageBody: string, read: ReadString): PageRegion[] {
  const block = namedBlock(pageBody, 'elements');
  if (block === undefined) return [];

  const factories = Object.keys(FACTORY_KIND).join('|');
  const entry = new RegExp(String.raw`(${IDENT})\s*:\s*${COMPONENT_SPELLING}(${factories})\s*(?:<[^>]*>)?\s*\(`, 'gu');
  const regions: PageRegion[] = [];
  let match: RegExpExecArray | null;
  while ((match = entry.exec(block)) !== null) {
    const key = match[1];
    const factory = match[2];
    if (key === undefined || factory === undefined) continue;
    const open = entry.lastIndex - 1;
    const call = callArguments(block, open);
    if (call === undefined) continue;
    regions.push(factoryRegion(key, factory, call, read));
    entry.lastIndex = open + call.length + 2;
  }
  return regions;
}

function factoryRegion(key: string, factory: string, call: string, read: ReadString): PageRegion {
  const first = argumentsOf(call)[0];
  const serialized = first === undefined ? undefined : regionLocator(factory, first, read);
  const unread = first !== undefined && serialized === undefined && (isFactoryCall(first) || read(first) === undefined) ? longSpellingOf(first) : undefined;
  const selector = serialized === undefined ? undefined : cssOf(serialized);
  const description = stringField(call, 'description');
  const readMode = stringField(call, 'read');
  return {
    key,
    kind: FACTORY_KIND[factory] ?? 'SECTION',
    ...(description === undefined ? {} : { description }),
    ...(selector === undefined ? {} : { selector }),
    ...(serialized === undefined ? {} : { serialized }),
    ...(factory === 'dialog' ? dialogActionsOf(call, read) : {}),
    ...choiceRoleOf(factory, call, read),
    ...(readMode === 'journal' || readMode === 'state' ? { read: readMode } : {}),
    ...(unread === undefined ? {} : { unread }),
    ...(ACTED_ON.includes(factory) ? { locator: `${COMPONENT_WRITTEN}${factory}(${longSpellingOf(call.trim())})` } : {}),
  };
}

/** The factories of an element a gesture is made on, whose declaration as written the report shows. */
const ACTED_ON: readonly string[] = ['button', 'link', 'textbox', 'checkbox', 'radioGroup'];

/** The option that names the role of the choices, when one does, and the role the runtime takes without it. */
const CHOICES: Readonly<Record<string, { readonly option?: string; readonly role: string }>> = {
  tabs: { option: 'tab', role: 'tab' },
  menu: { option: 'entry', role: 'menuitem' },
  radioGroup: { role: 'radio' },
};

// An option the analysis cannot read leaves the role unknown: the default would look for the wrong elements.
function choiceRoleOf(factory: string, call: string, read: ReadString): Pick<PageRegion, 'choiceRole'> {
  const choices = CHOICES[factory];
  if (choices === undefined) return {};
  if (choices.option === undefined) return { choiceRole: choices.role };
  const options = objectBodyOf(argumentsOf(call)[1]);
  const written = options === undefined ? undefined : objectEntries(options).get(choices.option);
  if (written === undefined) return { choiceRole: choices.role };
  const role = read(written);
  return role === undefined ? {} : { choiceRole: role };
}

function dialogActionsOf(call: string, read: ReadString): Pick<PageRegion, DialogAction | 'unreadActions'> {
  const options = objectBodyOf(argumentsOf(call)[1]);
  if (options === undefined) return {};
  const entries = objectEntries(options);
  const actions: { -readonly [Action in DialogAction]?: Adapters.SerializedLocator } = {};
  const unread: Partial<Record<DialogAction, string>> = {};
  for (const action of DIALOG_ACTIONS) {
    const expression = entries.get(action);
    if (expression === undefined) continue;
    const locator = locatorNamedAs(expression, 'button', read);
    if (locator === undefined) unread[action] = longSpellingOf(expression);
    else actions[action] = locator;
  }
  return { ...actions, ...(Object.keys(unread).length === 0 ? {} : { unreadActions: unread }) };
}

// Trailing comments blanked first: an apostrophe in one (« don't ») would be taken for an opening quote.
function objectBodyOf(argument: string | undefined): string | undefined {
  const written = argument === undefined ? undefined : blankEveryComment(argument).trim();
  return written?.startsWith('{') === true ? balanced(written, 0) : undefined;
}

/** The factories a name designates by its label rather than by a role: a field is named by the label beside it. */
const FOUND_BY_LABEL: readonly string[] = ['dropdown', 'textbox', 'checkbox'];

/** A factory's first argument as a locator: a name is the accessible name of the factory's role. */
function regionLocator(factory: string, argument: string, read: ReadString): Adapters.SerializedLocator | undefined {
  if (FOUND_BY_LABEL.includes(factory) && !isFactoryCall(argument)) {
    const value = read(argument);
    return value === undefined ? undefined : { kind: 'label', value };
  }
  const role = FACTORY_NAME_ROLE[factory];
  return role === undefined && !isFactoryCall(argument) ? undefined : locatorNamedAs(argument, role, read);
}

const isFactoryCall = (written: string): boolean => writtenAsLocator(written) || writtenAsComponent(written);

/** A locator as written, or a name: the accessible name of an element of that role. */
function locatorNamedAs(argument: string, role: string | undefined, read: ReadString): Adapters.SerializedLocator | undefined {
  if (isFactoryCall(argument)) return readLocator(argument, read);
  const name = role === undefined ? undefined : read(argument);
  return name === undefined || role === undefined ? undefined : { kind: 'role', role, name };
}

/** The CSS that finds a locator on a capture, for the locators that say it plainly. */
function cssOf(locator: Adapters.SerializedLocator): string | undefined {
  return locator.within === undefined ? plainCss(locator) : undefined;
}


function targetsOf(pageBody: string, read: ReadString): PageTarget[] {
  return [...bareLocatorsOf(namedBlock(pageBody, 'elements'), read), ...rowActionsOf(pageBody, read)];
}

function bareLocatorsOf(block: string | undefined, read: ReadString): PageTarget[] {
  if (block === undefined) return [];
  return [...objectEntries(blankEveryComment(block))].flatMap(([key, expression]) =>
    // Read under a plain name: a quoted key, `'search-box'`, is no identifier the entry pattern knows.
    writtenAsLocator(expression) ? targetEntriesOf(`entry: ${expression}`, '', read, LOCATOR_ENTRY).map((target) => ({ ...target, key })) : [],
  );
}

const LOCATOR_ENTRY = String.raw`${LOCATOR_SPELLING}${IDENT}`;

/** A row's action: a `UI.by` locator, a `UI.components.button` or a `UI.components.link`. */
const ACTION_ENTRY = String.raw`(?:${COMPONENT_SPELLING}|${LOCATOR_SPELLING})${IDENT}`;

/** A list's row actions, `accesses.withdraw`: one action of the page, repeated on every row. */
function rowActionsOf(pageBody: string, read: ReadString): PageTarget[] {
  const block = namedBlock(pageBody, 'elements');
  if (block === undefined) return [];
  const list = new RegExp(String.raw`(${IDENT})\s*:\s*${COMPONENT_SPELLING}list\s*\(`, 'gu');
  const actions: PageTarget[] = [];
  let match: RegExpExecArray | null;
  while ((match = list.exec(block)) !== null) {
    const call = callArguments(block, list.lastIndex - 1);
    if (match[1] === undefined || call === undefined) continue;
    const rowsArgument = argumentsOf(call)[0];
    const rows = rowsArgument === undefined ? undefined : readLocator(rowsArgument, read);
    const written = namedBlock(call, 'actions');
    actions.push(...[...targetEntriesOf(written, `${match[1]}.`, read, ACTION_ENTRY), ...namedButtonsOf(written, `${match[1]}.`, read)].map((action) => inRowsOf(action, rows)));
  }
  return actions;
}

/** The actions written as a name, the accessible name of a button, as the runtime takes them. */
function namedButtonsOf(block: string | undefined, prefix: string, read: ReadString): PageTarget[] {
  if (block === undefined) return [];
  return [...objectEntries(blankEveryComment(block))].flatMap(([key, expression]): PageTarget[] => {
    if (isFactoryCall(expression)) return [];
    const name = read(expression);
    return name === undefined ? [] : [{ key: `${prefix}${key}`, locator: expression, serialized: { kind: 'role', role: 'button', name }, type: 'button' }];
  });
}

// As the runtime looks it up: inside a row of its list, whatever `within` the action said.
function inRowsOf(action: PageTarget, rows: Adapters.SerializedLocator | undefined): PageTarget {
  return action.serialized === undefined || rows === undefined ? action : { ...action, serialized: { ...action.serialized, within: rows } };
}

function targetEntriesOf(block: string | undefined, prefix: string, read: ReadString, factories: string): PageTarget[] {
  if (block === undefined) return [];

  const entry = new RegExp(String.raw`(${IDENT})\s*:\s*(${factories})\s*\(`, 'gu');
  const targets: PageTarget[] = [];
  let match: RegExpExecArray | null;
  while ((match = entry.exec(block)) !== null) {
    const key = match[1];
    const factory = match[2];
    if (key === undefined || factory === undefined) continue;
    const open = entry.lastIndex - 1;
    const call = callArguments(block, open);
    if (call === undefined) continue;
    const locator = longSpellingOf(`${factory}(${call.trim()})`);
    const serialized = readLocator(locator, read);
    const type = typeOf(factory, serialized);
    targets.push({
      key: `${prefix}${key}`,
      locator,
      ...(serialized === undefined ? {} : { serialized }),
      ...(type === undefined ? {} : { type }),
    });
    entry.lastIndex = open + call.length + 2;
  }
  return targets;
}

function typeOf(factory: string, serialized: Adapters.SerializedLocator | undefined): string | undefined {
  const component = writtenAsComponent(factory) ? factoryNameOf(factory) : undefined;
  if (component === 'button' || component === 'link') return component;
  return serialized?.kind === 'role' ? serialized.role : undefined;
}

function namedBlock(body: string, name: string): string | undefined {
  const marker = new RegExp(String.raw`\b${name}\s*:\s*\{`, 'u').exec(body);
  return marker === null ? undefined : balanced(body, marker.index + marker[0].length - 1);
}

function stringField(text: string, name: string): string | undefined {
  return stringFieldAt(text, name)?.value;
}

/** A field written as a literal string, and where it begins in the text. */
function stringFieldAt(text: string, name: string): { readonly value: string; readonly index: number } | undefined {
  const match = new RegExp(String.raw`\b${name}\s*:\s*(['"` + '`' + String.raw`])((?:\\.|(?!\1).)*)\1`, 'u').exec(text);
  return match?.[2] === undefined ? undefined : { value: match[2].replace(/\\(.)/gu, '$1'), index: match.index };
}

/**
 * The body with every nested `{ … }` blanked, so that only the top-level fields remain. Its lines and its length are
 * kept: where a field is found in it is where it is written in the body.
 */
function blankNestedBlocks(body: string): string {
  let depth = 0;
  let quote: string | null = null;
  let kept = '';
  const blanked = (char: string): string => (depth === 0 ? char : char === '\n' ? '\n' : ' ');
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i] ?? '';
    if (quote !== null) {
      if (char === '\\') {
        kept += blanked(char) + blanked(body[i + 1] ?? '');
        i += 1;
        continue;
      }
      if (char === quote) quote = null;
      kept += blanked(char);
      continue;
    }
    if (char === "'" || char === '"' || char === '`') quote = char;
    if (char === '{') depth += 1;
    kept += blanked(char);
    if (char === '}') depth -= 1;
  }
  return kept;
}
