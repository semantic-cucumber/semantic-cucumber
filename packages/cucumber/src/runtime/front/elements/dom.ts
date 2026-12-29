import type { Adapters } from '@semantic-cucumber/system/adapters';
import { DISABLED_SOURCE } from '@semantic-cucumber/replay/internal';
import { By } from './locators';
import { noteContainer, noteTarget } from './declared-containers';
import { testIdSelector } from '../../../vocabulary/plain-css';
import { rowsDeclaration, type RowsDeclaration } from './list-rows';
import { declaredErrorCss, textboxReadingSource, type TextboxReading } from './textbox';
import { CHECKBOX_READING_SOURCE, CHECKBOX_SHOWN_SOURCE, SHOWN_WHATEVER_DISPLAYED_SOURCE, type CheckboxReading } from './checkbox';
import { ACTION_KINDS, Kind, KIND_ICON } from './kinds';
import { deferredHandle, elementGiven, elementOf, isLocator, isSelector, locatorOf, withElement } from './element-handles';
import type { AriaRole } from './aria-roles';
import { declaredName, reading, selectorOf, type ElementOptions, type ReadingOf } from './element-reading';
import { radioGroup } from './radio-group';
import { dropdown } from './choice/dropdown';

export { ACTION_KINDS, Kind, KIND_ICON };
export { deferredHandle, elementGiven, elementOf, isLocator, isSelector, locatorOf, withElement };
export { selectorOf, type ElementOptions, type ReadingOf };

/**
 * The same descriptor to act on an element and to observe it: data, not a function, resolved by the driver to
 * its own `getBy*`. Only the type comes from `system`, never runtime, so the package boundary holds.
 */
export type Locator = Adapters.SerializedLocator;

/**
 * `select` is the scope, `data` the reading: `data` always maps one resolved element to one object, the fan-out
 * over elements being the framework's job, not the corpus's.
 */
export interface Selector<T = unknown> {
  readonly kind: Kind;
  readonly select: string | Locator;
  /** Pure and serializable: it runs in the page. */
  readonly data: (element: Element) => T;
  /** Which of the elements found are shown, and read, when the browser's own truth of what it displays is not it. Runs in the page. */
  readonly shownWhen?: (element: Element) => boolean;
  /** Screenshot: `true` captures the `select` target, a CSS string another element (e.g. the whole container). Shown, never asserted. */
  readonly capture?: boolean | string;
  /** Report caption, for the payload and the capture. Defaults to the key. */
  readonly description?: string;
  /** Reading mode, when not the kind's default — a toaster read as what is shown now. */
  readonly read?: Adapters.DomProjection['mode'];
  /** CSS of the items read inside each element of the scope — a table's rows, a tab bar's tabs. */
  readonly items?: string;
  /** How `actor.choose`, `confirm` and `dismiss` act on this element — only on the kinds that have a gesture. */
  readonly gestures?: ElementGestures;
  /** A list's rows: the fields that find one, the targets it holds. */
  readonly rows?: RowsDeclaration<never, never>;
  /** The name its factory was given, `UI.components.checkbox('Gift wrapping')`: a failed state check names the element by it. */
  readonly name?: string;
  /** A dropdown that allows several choices. */
  readonly multiple?: true;
}

/** A toaster's selector: its kind is known to the page, which then offers its `visible` reading. */
export type ToasterSelector<T = unknown> = Selector<T> & { readonly kind: Kind.TOASTER };

/** A selector whose kind the types know: a page then knows what its handle is, and a check which states it reads. */
export type SelectorOf<K extends Kind, T = unknown> = Selector<T> & { readonly kind: K };

/** A button's or a link's selector, which a refusal takes. */
export type ActionSelector<T = unknown> = SelectorOf<Kind.BUTTON | Kind.LINK, T>;

/** The gestures an element brings: what `choose`, `confirm` and `dismiss` resolve to. */
export interface ElementGestures {
  /** The role of a choice inside the element (a tab bar's `tab` or `link`, a menu's `menuitem`). */
  readonly choiceRole?: AriaRole;
  /** A dialog's actions, located inside the dialog. */
  readonly confirm?: Locator;
  readonly dismiss?: Locator;
  /** What the user clicks to choose a radio its group hides: a star, a tile, given the radio's value. */
  readonly chooseWith?: (value: string) => Locator;
  /** What the user clicks to tick or untick a box the page hides: a track, a toggle drawn beside it. */
  readonly toggleWith?: Locator;
}

/** What a factory is given: a name as shown in the interface, or a locator. A string is never parsed. */
export type ElementTarget = string | Locator;

declare const ELEMENT_KIND: unique symbol;

/** A page's handle on one of its elements, typed by the element's kind. */
export interface ElementHandle<K extends Kind = Kind> {
  readonly [ELEMENT_KIND]: K;
}

/** A dialog of a page, which `confirm` and `dismiss` answer. */
export type DialogHandle = ElementHandle<Kind.DIALOG>;

/** A disclosure of a page, which `expand` and `collapse` act on. */
export type DisclosureHandle = ElementHandle<Kind.DISCLOSURE>;

/** A page's element `choose` picks a choice in. */
export type ChoiceHandle = ElementHandle<Kind.DROPDOWN | Kind.TABS | Kind.MENU | Kind.RADIOGROUP>;

/** What a gesture acts on: an element of a page, a `UI.components` element, or a `UI.by` locator. */
export type Actionable = ElementHandle | Selector | Locator;

/** What a refusal hides or disables: a button or a link, whether a page handle or a `UI.components` element, or a `UI.by` locator. */
export type ActionTarget = ElementHandle<Kind.BUTTON | Kind.LINK> | ActionSelector | Locator;

/** An action given to a factory, a dialog's `confirm` or a row's: a button's name, or what a gesture acts on. */
export type ActionOption = string | Actionable;

/** A name becomes the locator of `role` with that accessible name; anything else is resolved to its locator. */
function locate(target: ActionOption, role: AriaRole): Locator {
  return typeof target === 'string' ? By.role(role, target) : locatorOf(target);
}

/** A reading factory's two forms: a reading function, or the options with `fields` or `data`. */
function readSelector<T, F extends string>(
  kind: Kind,
  select: Locator,
  readingOrOptions: ((element: Element) => T) | ElementOptions<T, F>,
  options: Omit<ElementOptions<T, F>, 'data' | 'fields'>,
): Selector<NoInfer<ReadingOf<T, F>>> {
  if (typeof readingOrOptions === 'function') return selectorOf<Kind, T, F>(kind, select, readingOrOptions, options);
  return selectorOf<Kind, T, F>(kind, select, reading<T>(TEXT_READING), readingOrOptions);
}

function namedElement(name: string): Error {
  return new Error(`UI.components.element takes a UI.by locator: "${name}" names nothing without a role. A region of that name is UI.components.section('${name}').`);
}

const TEXT_READING = "(element) => ({ text: (element.textContent || '').trim() })";

const BUTTON_READING = `(element) => ({ text: (element.textContent || '').trim(), enabled: !(${DISABLED_SOURCE})(element) })`;

/** Whether the element is disabled, by the rule the action inventory reads too. */
export const DISABLED_READING = reading<{ disabled: boolean }>(`(element) => ({ disabled: (${DISABLED_SOURCE})(element) })`);

const LINK_READING = `(element) => ({ text: (element.textContent || '').trim(), href: element.getAttribute('href') || '', enabled: !(${DISABLED_SOURCE})(element) })`;

/** Whether a disclosure is open: its content laid out with a height, else its trigger's `aria-expanded`; `null` when neither says. */
function expandedReading(contentCss: string | undefined): string {
  if (contentCss !== undefined) {
    return (
      `(element) => { const content = document.querySelector(${JSON.stringify(contentCss)}); ` +
      'const box = content ? content.getBoundingClientRect() : null; ' +
      'return { expanded: box !== null && box.width > 0 && box.height > 0 }; }'
    );
  }
  return "(element) => { const state = element.getAttribute('aria-expanded'); return { expanded: state === null ? null : state === 'true' }; }";
}


/** Where a dialog's action is: a name is the dialog's own button of that name. */
function dialogAction(action: ActionOption, dialog: Locator): Locator {
  return { ...noteTarget(locate(action, 'button')), within: dialog };
}

function rowActions<A extends string>(actions: Readonly<Record<A, ActionOption>> | undefined): Readonly<Record<A, Locator>> | undefined {
  if (actions === undefined) return undefined;
  return Object.fromEntries(Object.entries<ActionOption>(actions).map(([name, action]) => [name, noteTarget(locate(action, 'button'))])) as Record<A, Locator>;
}

/**
 * **What an element is**: one factory per interface pattern, named after its ARIA pattern and
 * never after a look (`menu`, not `burgerMenu`). The factory fixes the kind, brings a default reading
 * and, for some, a gesture. `UI.components.element` is the way out for a block that matches no pattern.
 */
export const Dom = {
  /**
   * A toaster, read as a journal: caught as each message appears. Its target is `UI.by.css` or `UI.by.testId`. The
   * page also reads it as what is shown now: `Layout.toasts.visible` — one element, read two ways.
   */
  toaster<T = { text: string }, F extends string = never>(target: Locator, options: ElementOptions<T, F> = {}): ToasterSelector<NoInfer<ReadingOf<T, F>>> {
    const journal = (options.read ?? 'journal') === 'journal';
    const located = journal && target.kind === 'testId' ? By.css(testIdSelector(target.value)) : target;
    if (journal && located.kind !== 'css') {
      throw new Error(
        'UI.components.toaster read as a journal requires UI.by.css(…) or UI.by.testId(…): its observer is installed in the page and ' +
          'captures each message as it appears, before any accessible name is computed.',
      );
    }
    return selectorOf(Kind.TOASTER, located, reading<T>(TEXT_READING), options) as ToasterSelector<ReadingOf<T, F>>;
  },
  /** A dialog: its title, and optionally its `confirm`/`dismiss` actions, looked up inside it. */
  dialog<T = { heading: string }, F extends string = never>(
    target: ElementTarget,
    options: ElementOptions<T, F> & { confirm?: ActionOption; dismiss?: ActionOption } = {},
  ): SelectorOf<Kind.DIALOG, NoInfer<ReadingOf<T, F>>> {
    const select = noteContainer(locate(target, 'dialog'));
    const gestures: ElementGestures = {
      ...(options.confirm === undefined ? {} : { confirm: dialogAction(options.confirm, select) }),
      ...(options.dismiss === undefined ? {} : { dismiss: dialogAction(options.dismiss, select) }),
    };
    return selectorOf(
      Kind.DIALOG,
      select,
      reading<T>(
        // The visible title first: it is what the user reads; the aria-label only when there is none.
        "(element) => ({ heading: ((element.querySelector('h1, h2, h3, h4, h5, h6') || {}).textContent || " +
          "element.getAttribute('aria-label') || '').trim() })",
      ),
      options,
      { gestures },
    );
  },
  /** A list: the target locates its items, one row each — the text, or the `fields` given; `actions`, a row's targets. */
  list<T = { text: string }, F extends string = never, A extends string = never>(
    target: Locator,
    options: ElementOptions<T, F> & { actions?: Readonly<Record<A, ActionOption>> } = {},
  ): Selector<NoInfer<ReadingOf<T, F>>> & ([A] extends [never] ? unknown : { readonly rows: RowsDeclaration<F, A> }) {
    const actions = rowActions(options.actions);
    const rows = actions === undefined ? {} : { rows: rowsDeclaration(options.fields, actions) };
    if (actions !== undefined) noteContainer(target);
    return selectorOf(Kind.LIST, target, reading<T>(TEXT_READING), options, rows) as Selector<ReadingOf<T, F>> & { readonly rows: RowsDeclaration<F, A> };
  },
  /** A table: one row per data row, keyed by the column headers as shown. */
  table<T = Record<string, string>, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> = {}): Selector<NoInfer<ReadingOf<T, F>>> {
    return selectorOf(
      Kind.TABLE,
      locate(target, 'table'),
      reading<T>(
        "(row) => { const table = row.closest('table'); " +
          "const headers = table ? Array.from(table.querySelectorAll('thead th')).map((cell) => (cell.textContent || '').trim()) : []; " +
          "const record = {}; Array.from(row.querySelectorAll('td')).forEach((cell, index) => { " +
          "record[headers[index] || String(index)] = (cell.textContent || '').trim(); }); return record; }",
      ),
      options,
      { items: 'tr:has(td)' },
    );
  },
  /** A message shown to the user — an error banner, a notice. */
  alert<T = { text: string }, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> = {}): Selector<NoInfer<ReadingOf<T, F>>> {
    return selectorOf(Kind.ALERT, locate(target, 'alert'), reading<T>(TEXT_READING), options);
  },
  /** A tooltip, present only while hovered or focused. */
  tooltip<T = { text: string }, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> = {}): Selector<NoInfer<ReadingOf<T, F>>> {
    return selectorOf(Kind.TOOLTIP, locate(target, 'tooltip'), reading<T>(TEXT_READING), options);
  },
  /**
   * A named region of the page (ARIA `region`), read as its text unless told otherwise — by a reading
   * function, or `fields`. Often read for its presence only. A name is the region's accessible name.
   */
  section<T = { text: string }, F extends string = never>(
    target: ElementTarget,
    readingOrOptions: ((element: Element) => T) | ElementOptions<T, F> = {},
    options: Omit<ElementOptions<T, F>, 'data' | 'fields'> = {},
  ): Selector<NoInfer<ReadingOf<T, F>>> {
    return readSelector<T, F>(Kind.SECTION, locate(target, 'region'), readingOrOptions, options);
  },
  /**
   * A block that matches no ARIA pattern — a total, a photo, a notice — found by its locator and read like a
   * section. The last resort: a list, a table or a named region has its own factory.
   */
  element<T = { text: string }, F extends string = never>(
    target: Locator,
    readingOrOptions: ((element: Element) => T) | ElementOptions<T, F> = {},
    options: Omit<ElementOptions<T, F>, 'data' | 'fields'> = {},
  ): Selector<NoInfer<ReadingOf<T, F>>> {
    if (typeof target === 'string') throw namedElement(target);
    return readSelector<T, F>(Kind.ELEMENT, target, readingOrOptions, options);
  },
  /** A select field, acted on by `actor.choose`. With `multiple`, it takes a list. */
  dropdown,
  /**
   * A tab bar: one row per tab, `{ label, selected }`; `actor.choose(tabs, name)` clicks the tab of
   * that name inside the bar. `tab: 'link'` for a navigation made of links.
   */
  tabs<T = { label: string; selected: boolean }, F extends string = never>(
    target: ElementTarget,
    options: ElementOptions<T, F> & { tab?: 'tab' | 'link' } = {},
  ): SelectorOf<Kind.TABS, NoInfer<ReadingOf<T, F>>> {
    const tab = options.tab ?? 'tab';
    return selectorOf(
      Kind.TABS,
      noteContainer(locate(target, 'tablist')),
      reading<T>(
        "(element) => ({ label: (element.textContent || '').trim(), selected: element.getAttribute('aria-selected') === 'true' " +
          "|| element.getAttribute('aria-current') === 'page' || element.classList.contains('active') })",
      ),
      options,
      { items: tab === 'link' ? 'a[href], [role="link"]' : '[role="tab"]', gestures: { choiceRole: tab } },
    );
  },
  /** A menu behind its trigger: read `{ expanded }`; `actor.choose(menu, entry)` opens it, then picks. */
  menu<T = { expanded: boolean }, F extends string = never>(
    trigger: ElementTarget,
    options: ElementOptions<T, F> & { entry?: AriaRole } = {},
  ): SelectorOf<Kind.MENU, NoInfer<ReadingOf<T, F>>> {
    return selectorOf(
      Kind.MENU,
      noteTarget(noteContainer(locate(trigger, 'button'))),
      reading<T>("(element) => ({ expanded: element.getAttribute('aria-expanded') === 'true' })"),
      options,
      { gestures: { choiceRole: options.entry ?? 'menuitem' } },
    );
  },
  /**
   * A trigger that shows or hides a content — the ARIA disclosure pattern (an expandable panel, a
   * "show more"). Read `{ expanded }`; `actor.expand(it)` / `collapse(it)` click it only when needed.
   * Its state comes from `aria-expanded`; a trigger without it names its `content` (`UI.by.css`), open
   * when laid out with a height — a panel collapsed by `max-height: 0` is still in the DOM.
   */
  disclosure<T = { expanded: boolean | null }, F extends string = never>(
    trigger: ElementTarget,
    options: ElementOptions<T, F> & { content?: Locator } = {},
  ): SelectorOf<Kind.DISCLOSURE, NoInfer<ReadingOf<T, F>>> {
    const { content } = options;
    if (content !== undefined && (content.kind !== 'css' || content.within !== undefined)) {
      throw new Error(
        'UI.components.disclosure: its content is designated by UI.by.css(…) — its state is read in the page, where only CSS resolves.',
      );
    }
    return selectorOf(Kind.DISCLOSURE, noteTarget(locate(trigger, 'button')), reading<T>(expandedReading(content?.value)), options);
  },
  /**
   * A button, by its name or a locator: read `{ text, enabled }`, acted on by `actor.click`. Disabled by `:disabled`
   * (its attribute, or its fieldset's) or `aria-disabled="true"`, its own or the nearest ancestor's that carries it. Checked by `should.beEnabled` and `beDisabled`.
   */
  button<T = { text: string; enabled: boolean }, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> = {}): SelectorOf<Kind.BUTTON, NoInfer<ReadingOf<T, F>>> {
    return selectorOf(Kind.BUTTON, noteTarget(locate(target, 'button')), reading<T>(BUTTON_READING), options, declaredName(target));
  },
  /** A link, by its name or a locator: read `{ text, href, enabled }`, `href` as written in the page. */
  link<T = { text: string; href: string; enabled: boolean }, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> = {}): SelectorOf<Kind.LINK, NoInfer<ReadingOf<T, F>>> {
    return selectorOf(Kind.LINK, noteTarget(locate(target, 'link')), reading<T>(LINK_READING), options, declaredName(target));
  },
  /**
   * A text field, by its label or a locator: read `{ value, invalid, error, enabled }`, acted on by `actor.fill` and
   * `clear`. Its error is the message `aria-errormessage` designates, else `aria-describedby` while it is invalid, else
   * the `error` it declares (`UI.by.css` or `UI.by.testId`). Checked by `should.beInvalid(message?)`.
   */
  textbox<T = TextboxReading, F extends string = never>(target: ElementTarget, options: ElementOptions<T, F> & { error?: Locator } = {}): SelectorOf<Kind.TEXTBOX, NoInfer<ReadingOf<T, F>>> {
    const select = typeof target === 'string' ? By.label(target) : locatorOf(target);
    return selectorOf(Kind.TEXTBOX, noteTarget(select), reading<T>(textboxReadingSource(declaredErrorCss(options.error))), options, declaredName(target));
  },
  /**
   * A checkbox or a switch, by its label or a locator: read `{ label, checked, enabled }`, acted on by `check` and
   * `uncheck`. A box the page hides is ticked through a label that shows, else through what `toggleWith` designates.
   * It is read when itself or a label of it shows, and always when it declares `toggleWith`.
   */
  checkbox<T = CheckboxReading, F extends string = never>(
    target: ElementTarget,
    options: ElementOptions<T, F> & { toggleWith?: Locator } = {},
  ): SelectorOf<Kind.CHECKBOX, NoInfer<ReadingOf<T, F>>> {
    const select = typeof target === 'string' ? By.label(target) : locatorOf(target);
    const { toggleWith, ...reads } = options;
    const gestures = toggleWith === undefined ? {} : { gestures: { toggleWith } };
    const shownWhen = reading<boolean>(toggleWith === undefined ? CHECKBOX_SHOWN_SOURCE : SHOWN_WHATEVER_DISPLAYED_SOURCE);
    return selectorOf(Kind.CHECKBOX, noteTarget(select), reading<T>(CHECKBOX_READING_SOURCE), reads, { ...declaredName(target), ...gestures, shownWhen });
  },
  /** A group of radio buttons, acted on by `actor.choose`, by value or by name. */
  radioGroup,
};
