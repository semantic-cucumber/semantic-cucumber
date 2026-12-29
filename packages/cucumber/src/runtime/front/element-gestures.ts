import { By, Kind, type Locator, type Selector } from './pages';
import { radioGesture, type RadioChoices } from './elements/radio-group';

/** One gesture of the browser port, as an element's own gesture breaks down into. */
export type PortGesture =
  | { readonly verb: 'click'; readonly target: Locator; readonly actsOn?: Locator }
  | { readonly verb: 'check'; readonly target: Locator }
  | { readonly verb: 'select'; readonly target: Locator; readonly option: string | readonly string[] };

/**
 * What `actor.choose(element, option)` does: pick a named choice in a dropdown, a tab bar, a menu or a radio group.
 * Compositions of existing gestures, so that the browser port does not grow. A group's radio is found among the
 * `radios` it was read to offer, by its value, then by its name.
 */
export function gesturesToChoose(element: Selector, choice: string | readonly string[], radios?: RadioChoices): PortGesture[] {
  const scope = scopeOf(element);
  const role = element.gestures?.choiceRole;
  if (element.kind === Kind.DROPDOWN) return [{ verb: 'select', target: scope, option: choice }];
  // Only a dropdown is given a list, which the types keep from the other elements.
  const option = choice as string;
  if (element.kind === Kind.TABS && role !== undefined) {
    return [{ verb: 'click', target: { ...By.role(role, option), within: scope } }];
  }
  // A menu's entries often live in a popup attached elsewhere in the document: not looked up inside the trigger.
  if (element.kind === Kind.MENU && role !== undefined) {
    return [
      { verb: 'click', target: scope },
      { verb: 'click', target: By.role(role, option) },
    ];
  }
  if (element.kind === Kind.RADIOGROUP) {
    const gesture = radioGesture(scope, radios ?? { disabled: false, options: [] }, option, declaredGestures(element));
    return gesture === undefined ? [] : [gesture];
  }
  throw new Error(
    `choose applies to a dropdown, tabs, a menu or a radio group (UI.components.dropdown, UI.components.tabs, UI.components.menu, UI.components.radioGroup) — ` +
      `received a ${element.kind} element.`,
  );
}

/**
 * Why a tab bar cannot give the tab asked for, read just before the click: the bar is not on screen,
 * or no tab bears that name — then the ones it does show. Undefined when the tab is there. A click
 * would only wait in silence until the step times out.
 */
export function missingTab(option: string, names: readonly (string | undefined)[] | undefined): Error | undefined {
  if (names !== undefined && names.length > 0 && names.every((name) => name === undefined)) {
    return new Error(`choose "${option}": the tabs are read without a label. Give their reading a \`label\`.`);
  }
  if (names === undefined || names.length === 0) {
    return new Error(`choose "${option}": no tab on screen — the tab bar is not displayed, or it is empty.`);
  }
  if (names.includes(option)) return undefined;
  return new Error(`choose "${option}": no tab of that name in the tab bar — it shows ${names.map((name) => `"${name ?? ''}"`).join(', ')}.`);
}

/** What `actor.confirm(dialog)` or `actor.dismiss(dialog)` does: a click on the action the dialog declares. */
export function gestureToAnswer(element: Selector, answer: 'confirm' | 'dismiss'): PortGesture {
  if (element.kind !== Kind.DIALOG) {
    throw new Error(`${answer} applies to a dialog (UI.components.dialog) — received a ${element.kind} element.`);
  }
  const action = element.gestures?.[answer];
  if (action === undefined) {
    throw new Error(
      `This dialog does not declare its ${answer} action: ` +
        `UI.components.dialog(…, { ${answer}: '${answer === 'confirm' ? 'Confirm' : 'Cancel'}' }).`,
    );
  }
  return { verb: 'click', target: action };
}

/**
 * What `actor.expand(disclosure)` or `collapse` does, given the state read just before: a click on
 * the trigger when the state differs, nothing when it is already as wanted — a click on an open panel
 * would close it.
 */
export function gestureToDisclose(element: Selector, expand: boolean, expanded: boolean | null | undefined): PortGesture | undefined {
  const verb = expand ? 'expand' : 'collapse';
  if (element.kind !== Kind.DISCLOSURE) {
    throw new Error(`${verb} applies to a disclosure element (UI.components.disclosure) — received a ${element.kind} element.`);
  }
  if (expanded === undefined) {
    throw new Error(`${verb}: the trigger of this element is not on screen.`);
  }
  if (expanded === null) {
    throw new Error(
      `${verb}: the state of this element cannot be read — its trigger has no aria-expanded. ` +
        'Name the content it shows: UI.components.disclosure(…, { content: UI.by.css(\'…\') }).',
    );
  }
  return expanded === expand ? undefined : { verb: 'click', target: scopeOf(element) };
}

function scopeOf(element: Selector): Locator {
  if (typeof element.select === 'string') return By.css(element.select);
  return element.select;
}

/** What a declared control says of its gestures: the name failures give it, what the user clicks when it hides. */
export function declaredGestures(element: Selector): { name?: string; chooseWith?: (value: string) => Locator; toggleWith?: Locator } {
  const { chooseWith, toggleWith } = element.gestures ?? {};
  return { ...(element.name === undefined ? {} : { name: element.name }), ...(chooseWith === undefined ? {} : { chooseWith }), ...(toggleWith === undefined ? {} : { toggleWith }) };
}
