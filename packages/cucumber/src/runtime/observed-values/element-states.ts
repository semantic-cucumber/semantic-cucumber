import { Kind } from '../front/elements/kinds';
import { choiceAmong, choiceShown, unreadableChoices, type ChoiceOption } from '../front/elements/choice/choice-option';
import type { RadioOption } from '../front/elements/radio-group';
import type { Subject, Vocabulary } from './observed';
import { isWholeReading } from './provenance';
import { check } from './verification';
import { objectVocabulary, vocabularyOf } from './vocabulary';

/** What an element that can be disabled reads of its state: a button, a field, a box, a group of radios. */
export interface EnabledState {
  readonly enabled: boolean;
}

/** What a field that can be refused reads of its state. `error` is null when no message is linked to it. */
export interface InvalidState {
  readonly invalid: boolean;
  readonly error: string | null;
  /** The link whose ids are none in the page, when no message is read. */
  readonly danglingLink?: { readonly attribute: string; readonly ids: string };
}

/** What a box that can be ticked reads of its state. `'mixed'` is partly ticked, neither state. */
export interface CheckedState {
  readonly checked: boolean | 'mixed';
}

/** What a group of radios reads of its choice. `chosen` is null while no radio is checked. */
export interface ChosenState {
  readonly chosen: RadioOption | null;
  readonly options: readonly RadioOption[];
}

/** What a dropdown declared `multiple` reads of its choice. */
export interface ManyChosenState {
  readonly chosen: readonly RadioOption[];
  readonly options: readonly RadioOption[];
}

export interface EnabledChecks {
  /** Neither `:disabled` nor under `aria-disabled="true"`, its own or the nearest ancestor's that carries it. */
  beEnabled(): void;
  /** `:disabled`, or under `aria-disabled="true"`. A group of radios or a dropdown is also disabled when every choice is. */
  beDisabled(): void;
}

export interface InvalidChecks {
  /**
   * Refused: an `aria-invalid` other than "false" or an empty value, or `:user-invalid`. Given a message, the error of
   * the field reads it, whole.
   */
  beInvalid(message?: string): void;
}

export interface CheckedChecks {
  /** Ticked: a native checkbox's `checked`, or `aria-checked="true"`. A mixed box is not. */
  beChecked(): void;
  /** Neither ticked nor partly: a mixed box is not unchecked either. */
  beUnchecked(): void;
}

export interface ChosenChecks {
  /** The radio of that value is checked, else the radio of that name, as `actor.choose` finds it. */
  haveChosen(choice: string): void;
}

export interface ManyChosenChecks {
  /** Exactly these options are selected, each by its value, else by its label, in any order. */
  haveChosen(choices: readonly string[]): void;
}

type ChecksOfAState = (subject: Subject) => object;

const enabledChecks: ChecksOfAState = ({ data, provenance }): EnabledChecks => ({
  beEnabled: () => check(provenance, 'beEnabled', () => assertEnabled(data, true)),
  beDisabled: () => check(provenance, 'beDisabled', () => assertEnabled(data, false)),
});

const invalidChecks: ChecksOfAState = ({ data, provenance }): InvalidChecks => ({
  beInvalid: (message) => check(provenance, 'beInvalid', () => assertInvalid(data, message)),
});

const checkedChecks: ChecksOfAState = ({ data, provenance }): CheckedChecks => ({
  beChecked: () => check(provenance, 'beChecked', () => assertChecked(data, true)),
  beUnchecked: () => check(provenance, 'beUnchecked', () => assertChecked(data, false)),
});

/** How a failure names what a choice offers. */
interface ChoiceWords {
  readonly offered: 'radios' | 'options';
  readonly shownTextWord: 'name' | 'label';
}

const choiceChecks =
  (words: ChoiceWords): ChecksOfAState =>
  ({ data, provenance }) => ({
    haveChosen: (choice: string | readonly string[]) => check(provenance, 'haveChosen', () => assertChosen(data, choice, words)),
  });

const radioChecks = choiceChecks({ offered: 'radios', shownTextWord: 'name' });
const dropdownChecks = choiceChecks({ offered: 'options', shownTextWord: 'label' });

const STATE_CHECKS: Partial<Record<Kind, readonly ChecksOfAState[]>> = {
  [Kind.BUTTON]: [enabledChecks],
  [Kind.LINK]: [enabledChecks],
  [Kind.TEXTBOX]: [enabledChecks, invalidChecks],
  [Kind.CHECKBOX]: [enabledChecks, checkedChecks],
  [Kind.RADIOGROUP]: [enabledChecks, radioChecks],
  [Kind.DROPDOWN]: [enabledChecks, dropdownChecks],
};

/**
 * What `should` gives on one element of a page: what any observed object carries, and the states of its kind. A part
 * of what it reads, the options of a group for instance, is no element and carries the checks of any observed value.
 */
export function elementVocabulary(kind: Kind): Vocabulary {
  const states = STATE_CHECKS[kind] ?? [];
  return (subject) => (isWholeReading(subject.provenance) ? Object.assign(objectVocabulary(subject), ...states.map((checks) => checks(subject))) : vocabularyOf(subject));
}

function assertEnabled(element: object, wantEnabled: boolean): readonly unknown[] {
  const { enabled } = stateOf<EnabledState>(element, '"enabled"', (read) => typeof read.enabled === 'boolean');
  if (enabled !== wantEnabled) throw new Error(`It is ${enabled ? 'enabled' : 'disabled'}.`);
  return [element];
}

const MIXED = 'mixed, neither checked nor unchecked (aria-checked="mixed" or indeterminate)';

function assertChecked(element: object, wantChecked: boolean): readonly unknown[] {
  const { checked } = stateOf<CheckedState>(element, '"checked"', (read) => typeof read.checked === 'boolean' || read.checked === 'mixed');
  if (checked !== wantChecked) throw new Error(`It is ${checked === 'mixed' ? MIXED : checked ? 'checked' : 'unchecked'}.`);
  return [element];
}

type ReadChoice = ChosenState | ManyChosenState;

function assertChosen(element: object, choice: string | readonly string[], words: ChoiceWords): readonly unknown[] {
  const unreadable = unreadableChoices(element);
  if (unreadable !== undefined) throw new Error(unreadable);
  const { chosen, options } = stateOf<ReadChoice>(element, '"chosen" and "options"', (read) => Array.isArray(read.options) && read.chosen !== undefined);
  const several = Array.isArray(chosen);
  if (several !== Array.isArray(choice)) {
    throw new Error(several ? 'It allows several choices: give haveChosen a list.' : 'It allows one choice: give haveChosen a text, not a list.');
  }
  const expected = [choice].flat().map((each) => expectedOption(options, each, words));
  const selected = [chosen ?? []].flat();
  if (!sameOptions(expected, selected)) throw new Error(`Expected ${shownOptions(expected)}, but ${shownOptions(selected)} is chosen.`);
  return [element];
}

function expectedOption(options: readonly ChoiceOption[], choice: string, { offered, shownTextWord }: ChoiceWords): ChoiceOption {
  const option = choiceAmong(options, choice);
  if (option === undefined) throw new Error(`None of its ${offered} has the value or the ${shownTextWord} "${choice}". It offers ${shownOptions(options)}.`);
  return option;
}

function sameOptions(expected: readonly ChoiceOption[], selected: readonly ChoiceOption[]): boolean {
  const written = (options: readonly ChoiceOption[]) => JSON.stringify(options.map(({ value, label }) => JSON.stringify([value, label])).sort());
  return written(expected) === written(selected);
}

function shownOptions(options: readonly ChoiceOption[]): string {
  return options.length === 0 ? 'none' : options.map(choiceShown).join(', ');
}

// The remedy is in the message: a check that finds no message cannot tell a page that shows none from one that does not link it.
const LINK_THE_MESSAGE =
  'Link it in the page with aria-errormessage="<id of the message>", or with aria-describedby on a field marked aria-invalid="true". ' +
  "You can also declare where it is shown, with UI.components.textbox('…', { error: UI.by.testId('…') }).";

function assertInvalid(element: object, message: string | undefined): readonly unknown[] {
  const field = stateOf<InvalidState>(element, '"invalid" and "error"', (read) => typeof read.invalid === 'boolean' && read.error !== undefined);
  if (!field.invalid) throw new Error('It is valid.');
  if (message !== undefined && field.error !== message) throw new Error(`Expected its error to read "${message}", but ${errorRead(field)}`);
  return [element];
}

function errorRead({ error, danglingLink }: InvalidState): string {
  if (error === null && danglingLink !== undefined) return `${danglingLink.attribute} points to "${danglingLink.ids}", which is not in the page.`;
  if (error === null) return `no message is linked to the field. ${LINK_THE_MESSAGE}`;
  if (error === '') return 'the message linked to it is empty or not in the page.';
  return `it reads "${error}".`;
}

// The kind of an element says which states it has, and a reading the page gave in place of the default one may leave one out.
function stateOf<State>(element: object, missing: string, reads: (read: Partial<State>) => boolean): State {
  if (reads(element as Partial<State>)) return element as State;
  throw new Error(`It reads { ${Object.keys(element).join(', ')} }, without ${missing}. A reading given with data or fields replaces the one this check reads.`);
}
