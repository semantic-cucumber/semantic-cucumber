import { ACCESSIBLE_TEXT_SOURCE, DISABLED_SOURCE } from '@semantic-cucumber/replay/internal';
import { ACCESSIBLE_NAME_SOURCE } from '../accessible-name';
import { Kind } from '../kinds';
import { locatorOf } from '../element-handles';
import { By } from '../locators';
import { choiceAmong, choiceShown, type ChoiceOption } from './choice-option';
import { declaredName, reading, selectorOf, type ElementOptions, type ReadingOf } from '../element-reading';
import type { ElementTarget, Locator, Selector, SelectorOf } from '../dom';

/** One option of a select: its value, and the label the user reads. */
export type DropdownOption = ChoiceOption;

/** What a `UI.components.dropdown` reads. `chosen` is `null` while no option is selected. */
export interface DropdownReading {
  readonly label: string;
  readonly chosen: DropdownOption | null;
  readonly options: readonly DropdownOption[];
  readonly enabled: boolean;
}

/** What a dropdown declared `multiple` reads: every option selected. */
export interface MultipleDropdownReading extends Omit<DropdownReading, 'chosen'> {
  readonly chosen: readonly DropdownOption[];
}

/** A dropdown declared `multiple`, which `actor.choose` gives a list of choices. */
export interface ManyChoices {
  readonly multiple: true;
}

// The text of a label walks its options too, when it wraps the select.
const SELECT_LABELS_SOURCE =
  '(element) => { ' +
  `const text = (${ACCESSIBLE_TEXT_SOURCE}); ` +
  "return Array.from(element.labels || []).map((label) => text(label, element)).filter(Boolean).join(' '); }";

// What a locator was given for, told by the element itself, and what to write for it instead.
const NOT_A_SELECT_SOURCE =
  '(element) => { ' +
  "const found = (element.tagName === 'LABEL' && element.control) || element; " +
  "const role = found.getAttribute('role'); " +
  "const type = found.tagName === 'INPUT' ? found.type : undefined; " +
  "if (found.tagName === 'OPTION') return 'this element is an <option>. Name its <select>.'; " +
  "if (found.querySelector('select')) return 'this element holds a <select>. Name the <select> itself.'; " +
  "if (role === 'tablist') return 'this element is a tab list. Declare it with UI.components.tabs in a page.'; " +
  "if (role === 'tab') return 'this element is a tab. Click it with actor.click, or declare its bar with UI.components.tabs in a page.'; " +
  "if (role === 'radio' || type === 'radio') return 'this element is a radio button. Tick it with actor.check.'; " +
  "if (role === 'radiogroup' || found.querySelector('input[type=radio], [role=radio]')) return 'this element is a radio group. Declare it with UI.components.radioGroup in a page.'; " +
  "if (role === 'checkbox' || role === 'switch' || type === 'checkbox') return 'this element is a checkbox. Tick it with actor.check or actor.uncheck.'; " +
  "if (role === 'menuitem') return 'this element is a menu entry. Click it with actor.click.'; " +
  "if (found.tagName === 'TEXTAREA' || (role !== 'combobox' && type !== undefined && !['button', 'submit', 'reset', 'image', 'file', 'range', 'color'].includes(type))) return 'this element is a text field. Write in it with actor.fill.'; " +
  "return 'this element is a <' + found.tagName.toLowerCase() + \">. For a list of your own, declare UI.components.menu in a page, with { entry: 'option' } when its entries are options.\"; }";

/** What tells the reading of a declared dropdown apart from that of a select a locator names. */
interface SelectReading {
  readonly refusedElement: string;
  readonly refusedMultiplicity: string;
  readonly extraFields: string;
  readonly chosen: 'selected' | 'selected[0] || null';
}

/**
 * The reading of a select. Where its choice cannot be read, `chosen` and `options` are left out and
 * `unreadableChoices` says why: an empty list would pass for a list offering nothing.
 */
function selectReadingSource({ refusedElement, refusedMultiplicity, extraFields, chosen }: SelectReading): string {
  return (
    '(target) => { ' +
    // A gesture follows a label to its select: the reading does too.
    "const element = target.tagName === 'LABEL' && target.control && target.control.tagName === 'SELECT' ? target.control : target; " +
    `const disabled = (${DISABLED_SOURCE}); ` +
    `const nameOf = (${ACCESSIBLE_NAME_SOURCE}); ` +
    `const common = { label: nameOf(element, ${SELECT_LABELS_SOURCE}), enabled: !disabled(element) }; ` +
    `if (element.tagName !== 'SELECT') return { ...common, unreadableChoices: ${refusedElement} }; ` +
    refusedMultiplicity +
    "const optionOf = (option) => ({ value: option.value, label: (option.label || option.textContent || '').replace(/\\s+/g, ' ').trim() }); " +
    'const options = Array.from(element.options); ' +
    'const selected = options.filter((option) => option.selected).map(optionOf); ' +
    `return { ...common, ${extraFields}chosen: ${chosen}, options: options.map(optionOf), ` +
    'enabled: common.enabled && (options.length === 0 || options.some((option) => !disabled(option))) }; }'
  );
}

/** The reading of a dropdown a page declares, of one choice or `multiple`. */
export function dropdownReadingSource(multiple: boolean): string {
  const otherKind = multiple
    ? 'This dropdown is declared { multiple: true }, and its <select> allows only one choice.'
    : 'This <select> allows several choices: declare it with UI.components.dropdown(…, { multiple: true }).';
  return selectReadingSource({
    refusedElement: `'UI.components.dropdown reads a <select>, and this element is a <' + element.tagName.toLowerCase() + '>.'`,
    refusedMultiplicity: `if (element.multiple !== ${String(multiple)}) return { ...common, unreadableChoices: ${JSON.stringify(otherKind)} }; `,
    extraFields: '',
    chosen: multiple ? 'selected' : 'selected[0] || null',
  });
}

/** The reading of a select a locator names: it says itself whether it takes several choices. */
export function locatedSelectReadingSource(): string {
  return selectReadingSource({
    refusedElement: `'with a locator, choose needs a <select>, and ' + (${NOT_A_SELECT_SOURCE})(element)`,
    refusedMultiplicity: '',
    extraFields: 'multiple: element.multiple, ',
    chosen: 'selected',
  });
}

/** The dropdown as `actor.choose` reads it: a reading replaced by `fields` or `data` keeps the options of its page. */
export function dropdownChoicesOf(dropdown: Selector): Selector {
  return { ...dropdown, data: reading(dropdownReadingSource(dropdown.multiple === true)) };
}

/** The select a locator names, which no page declares: one choice or several, as the element says. */
export function selectAt(locator: Locator): Selector {
  return selectorOf(Kind.DROPDOWN, locator, reading(locatedSelectReadingSource()), {}, { gestures: { choiceRole: 'option' } });
}

/** What `actor.choose` reads of a dropdown, whatever reading the page declared for it. */
export type DropdownChoices =
  | { readonly unreadableChoices: string }
  | { readonly unreadableChoices?: undefined; readonly options: readonly ChoiceOption[]; readonly multiple?: boolean };

function missingChoices(wanted: readonly string[], options: readonly ChoiceOption[]): readonly string[] {
  return wanted.filter((choice) => choiceAmong(options, choice) === undefined);
}

/** Nothing more to wait for: every choice asked is offered, or the list will never be read. */
export function choicesAreSettled(wanted: string | readonly string[], read: DropdownChoices | undefined): boolean {
  return read !== undefined && (read.unreadableChoices !== undefined || missingChoices([wanted].flat(), read.options).length === 0);
}

/** Why the dropdown cannot be given what is asked, read just before the gesture. */
export function refusedChoice(wanted: string | readonly string[], read: DropdownChoices | undefined): Error | undefined {
  const asked = `choose ${[wanted].flat().map((choice) => `"${choice}"`).join(', ') || 'nothing'}`;
  if (read === undefined) return new Error(`${asked}: the dropdown is not on screen.`);
  if (read.unreadableChoices !== undefined) return new Error(`${asked}: ${read.unreadableChoices}`);
  const count = [wanted].flat().length;
  if (read.multiple === false && count !== 1) return new Error(`${asked}: this <select> takes one choice, and ${count} were given.`);
  const missing = missingChoices([wanted].flat(), read.options);
  if (missing.length === 0) return undefined;
  const offered = read.options.map(choiceShown).join(', ') || 'none';
  return new Error(`${asked}: no option of the value or the label "${missing[0]}" in the dropdown — it offers ${offered}.`);
}

/**
 * A select field, by its label or a locator: read `{ label, chosen, options, enabled }`, acted on by
 * `actor.choose(field, value or label)`. With `multiple`, `chosen` and `choose` take a list.
 */
export function dropdown<T = MultipleDropdownReading, F extends string = never>(
  target: ElementTarget,
  options: ElementOptions<T, F> & { multiple: true },
): SelectorOf<Kind.DROPDOWN, NoInfer<ReadingOf<T, F>>> & ManyChoices;
export function dropdown<T = DropdownReading, F extends string = never>(
  target: ElementTarget,
  options?: ElementOptions<T, F> & { multiple?: false },
): SelectorOf<Kind.DROPDOWN, NoInfer<ReadingOf<T, F>>>;
export function dropdown<T, F extends string = never>(
  target: ElementTarget,
  options: ElementOptions<T, F> & { multiple?: boolean } = {},
): SelectorOf<Kind.DROPDOWN, NoInfer<ReadingOf<T, F>>> {
  const { multiple = false, ...reads } = options;
  const select = typeof target === 'string' ? By.label(target) : locatorOf(target);
  return selectorOf(Kind.DROPDOWN, select, reading<T>(dropdownReadingSource(multiple)), reads, {
    ...declaredName(target),
    ...(multiple ? { multiple: true as const } : {}),
    gestures: { choiceRole: 'option' },
  });
}
