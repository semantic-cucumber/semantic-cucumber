import { ACCESSIBLE_TEXT_SOURCE, DISABLED_SOURCE } from '@semantic-cucumber/replay';
import type { SerializedLocator as Locator } from '@semantic-cucumber/system';
import { By } from './locators';
import { noteContainer } from './declared-containers';
import { Kind } from './kinds';
import { locatorOf } from './element-handles';
import { declaredName, reading, selectorOf, type ElementOptions, type ReadingOf } from './element-reading';
import { ACCESSIBLE_NAME_SOURCE, LABELS_OR_TEXT_SOURCE } from './accessible-name';
import { CLICK_REACH_SOURCE, cssString, labelLocator, UNREACHED, type ClickReach } from './click-reach';
import type { ElementTarget, Selector, SelectorOf } from './dom';

/** One radio of a group: its value, and the name it is read out by. */
export interface RadioOption {
  readonly value: string;
  readonly label: string;
}

/**
 * What a `UI.components.radioGroup` reads. `chosen` is `null` while no radio is checked. `name` names the group in a failed
 * check: found by a locator, it shows no text of its own that would.
 */
export interface RadioGroupReading {
  readonly name: string;
  readonly chosen: RadioOption | null;
  readonly options: readonly RadioOption[];
  readonly enabled: boolean;
}

/**
 * The radios of a group, as source run in the page, a component's shadow root included. A radio's value is its `value`
 * attribute, read rather than the property, which a native radio without one gives as `"on"`; without one, its name
 * stands for its value, so that a choice by value still finds it. Names are the accessible names the browser computes
 * (`ACCESSIBLE_NAME_SOURCE`). A native radio is read by its own `checked`, the state it holds now, any other by
 * `aria-checked`.
 */
const RADIOS_SOURCE =
  '(element) => { ' +
  `const disabled = (${DISABLED_SOURCE}); ` +
  `const nameOf = (${ACCESSIBLE_NAME_SOURCE}); ` +
  `const text = (${ACCESSIBLE_TEXT_SOURCE}); ` +
  "const legend = (group) => { const first = group.tagName === 'FIELDSET' ? Array.from(group.children).find((child) => child.tagName === 'LEGEND') : null; return first ? text(first) : ''; }; " +
  "const isRadio = (node) => (node.tagName === 'INPUT' && String(node.getAttribute('type') || '').toLowerCase() === 'radio') || node.getAttribute('role') === 'radio'; " +
  'const radios = []; ' +
  'const collect = (root) => Array.from(root.querySelectorAll(\'*\')).forEach((node) => { if (isRadio(node)) radios.push(node); if (node.shadowRoot) collect(node.shadowRoot); }); ' +
  'collect(element); ' +
  'return { name: nameOf(element, legend), disabled: disabled(element), radios: radios.map((radio) => { ' +
  `const label = nameOf(radio, ${LABELS_OR_TEXT_SOURCE}); ` +
  "const value = radio.getAttribute('value'); " +
  "const checked = radio.tagName === 'INPUT' ? radio.checked === true : radio.getAttribute('aria-checked') === 'true'; " +
  'return { node: radio, value: value === null ? label : value, label, valued: value !== null, checked, disabled: disabled(radio) }; }) }; }';

/**
 * The reading of a `UI.components.radioGroup`. The group can be acted on when it is not disabled and one of its radios is not: a
 * group whose every radio is disabled offers no choice.
 */
export const RADIO_GROUP_READING_SOURCE =
  `(element) => { const group = (${RADIOS_SOURCE})(element); ` +
  'const chosen = group.radios.find((radio) => radio.checked); ' +
  'return { name: group.name, chosen: chosen ? { value: chosen.value, label: chosen.label } : null, ' +
  'options: group.radios.map((radio) => ({ value: radio.value, label: radio.label })), ' +
  'enabled: !group.disabled && (group.radios.length === 0 || group.radios.some((radio) => !radio.disabled)) }; }';

/**
 * A radio as `actor.choose` needs it: whether its value is written in the page, whether it can be checked, whether it
 * is, and how a click reaches it.
 */
export interface RadioChoice extends RadioOption {
  readonly valued: boolean;
  readonly disabled: boolean;
  readonly checked?: boolean;
  readonly reach?: ClickReach;
}

/** What `actor.choose` reads of a group, whatever reading the page declared for it. */
export interface RadioChoices {
  readonly disabled: boolean;
  readonly options: readonly RadioChoice[];
}

const RADIO_CHOICES_SOURCE =
  `(element) => { const group = (${RADIOS_SOURCE})(element); ` +
  `const reach = (${CLICK_REACH_SOURCE}); ` +
  'return { disabled: group.disabled, options: group.radios.map((radio) => ({ value: radio.value, label: radio.label, valued: radio.valued, disabled: radio.disabled, checked: radio.checked, reach: reach(radio.node) })) }; }';

/**
 * The group as `actor.choose` reads it: a reading replaced by `fields` or `data` keeps the radios from its page, and
 * the choice must still find them.
 */
export function radioChoicesOf(group: Selector): Selector {
  return { ...group, data: reading(RADIO_CHOICES_SOURCE) };
}

/** The radio a choice designates: the one of that value first, else the one of that name. */
export function radioChosenBy<O extends RadioOption>(options: readonly O[], choice: string): O | undefined {
  return options.find((option) => option.value === choice) ?? options.find((option) => option.label === choice);
}

/** How a failure shows a radio: its value, and its name beside it when the two differ. */
export function radioShown(option: RadioOption): string {
  return option.label === '' || option.label === option.value ? `"${option.value}"` : `"${option.value}" (${option.label})`;
}

/**
 * Why a group cannot give the radio asked for, read just before the gesture: the group is not on screen, or none of
 * its radios has that value or name — then the ones it offers. Undefined when the radio is there.
 */
export function missingRadio(choice: string, options: readonly RadioOption[] | undefined): Error | undefined {
  if (options === undefined || options.length === 0) {
    return new Error(`choose "${choice}": no radio on screen — the radio group is not displayed, or it is empty.`);
  }
  if (radioChosenBy(options, choice) !== undefined) return undefined;
  return new Error(`choose "${choice}": no radio of that value or name in the radio group — it offers ${options.map(radioShown).join(', ')}.`);
}

/** A gesture that chooses a radio: a check on the radio itself, or a click elsewhere that acts on it. */
export type RadioGesture = { readonly verb: 'check'; readonly target: Locator } | { readonly verb: 'click'; readonly target: Locator; readonly actsOn: Locator };

/** What the declaration of a group says of its choice: its name, and what the user clicks when its radios hide. */
export interface DeclaredChoice {
  readonly name?: string;
  readonly chooseWith?: (value: string) => Locator;
}

/**
 * How `actor.choose` chooses the radio `choice` designates in a group, or why it cannot. A disabled radio, or group, is
 * refused at once, where a check would wait for it until the step times out. The radio is checked where a click reaches
 * it, else, unless it is checked already, through a label that shows or what the group declares the user clicks
 * (`chooseWith`), a click that could undo a choice; a radio nothing reaches is refused, saying what to declare.
 * Undefined when nothing is to be done. A radio found by its value is located by it, the data of
 * the step, a radio not always having a name.
 */
export function radioGesture(group: Locator, choices: RadioChoices, choice: string, declared: DeclaredChoice = {}): RadioGesture | undefined {
  const radio = radioChosenBy(choices.options, choice);
  if (radio === undefined) throw missingRadio(choice, choices.options) as Error;
  if (choices.disabled) throw new Error(`choose "${choice}": the radio group is disabled, so none of its radios can be chosen.`);
  if (radio.disabled) throw new Error(`choose "${choice}": the radio ${radioShown(radio)} is disabled, so it cannot be chosen.`);
  const target = radioLocator(group, radio, choice);
  const reach = radio.reach ?? { self: true };
  if ('self' in reach) return { verb: 'check', target };
  if (radio.checked === true) return undefined;
  if ('label' in reach) return { verb: 'click', target: labelLocator(reach.label, group), actsOn: target };
  if (declared.chooseWith !== undefined) return { verb: 'click', target: declared.chooseWith(radio.value), actsOn: target };
  throw new Error(
    `choose "${choice}": the radio ${radioShown(radio)} ${UNREACHED}. ` +
      `Declare what the user clicks with UI.components.radioGroup('${declared.name ?? '…'}', { chooseWith: (value) => UI.by.… }).`,
  );
}

function radioLocator(group: Locator, radio: RadioChoice, choice: string): Locator {
  if (radio.valued && radio.value === choice) {
    const value = cssString(radio.value);
    return { kind: 'css', value: `input[type="radio"][value=${value}], [role="radio"][value=${value}]`, within: group };
  }
  return { ...By.role('radio', radio.label), within: group };
}

/**
 * A group of radio buttons, by its name or a locator: read `{ name, chosen, options, enabled }`, acted on by
 * `actor.choose(group, value or name)`. A name designates an element of role `radiogroup`; a `<fieldset>` without that
 * role is a `group`, declared by `UI.by.role('group', '…')`.
 */
export function radioGroup<T = RadioGroupReading, F extends string = never>(
  target: ElementTarget,
  options: ElementOptions<T, F> & { chooseWith?: (value: string) => Locator } = {},
): SelectorOf<Kind.RADIOGROUP, NoInfer<ReadingOf<T, F>>> {
  const select = noteContainer(typeof target === 'string' ? By.role('radiogroup', target) : locatorOf(target));
  const { chooseWith, ...reads } = options;
  const gestures = { choiceRole: 'radio', ...(chooseWith === undefined ? {} : { chooseWith }) };
  return selectorOf(Kind.RADIOGROUP, select, reading<T>(RADIO_GROUP_READING_SOURCE), reads, { ...declaredName(target), gestures });
}
