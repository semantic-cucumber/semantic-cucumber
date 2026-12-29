/** Decides both the default observation mode (journal or state) and the report icon; set by the `UI.components.` factory. */
export enum Kind {
  /** Appears then disappears: a **journal**, caught as it appears. 🔔 */
  TOASTER = 'TOASTER',
  /** A named region of the page (ARIA `region`): persists. **State**. ▤ */
  SECTION = 'SECTION',
  /** A block that matches no ARIA pattern, found by its locator: persists. **State**. ▢ */
  ELEMENT = 'ELEMENT',
  /** A dialog: persists. **State**. ▭ */
  DIALOG = 'DIALOG',
  /** A list: one row per item. */
  LIST = 'LIST',
  /** A table: one row per data row, keyed by column header. */
  TABLE = 'TABLE',
  /** A message shown to the user (error banner, notice). */
  ALERT = 'ALERT',
  /** A tooltip, present only while hovered or focused. */
  TOOLTIP = 'TOOLTIP',
  /** A select field: read `{ label, chosen, options, enabled }`, acted on by `choose`. */
  DROPDOWN = 'DROPDOWN',
  /** A tab bar: read for its tabs, acted on by `choose`. */
  TABS = 'TABS',
  /** A menu behind a trigger: read for its state, acted on by `choose`. */
  MENU = 'MENU',
  /** A trigger that shows or hides a content (ARIA disclosure): read `{ expanded }`, acted on by `expand`/`collapse`. */
  DISCLOSURE = 'DISCLOSURE',
  /** A button: read `{ text, enabled }`, acted on by `click`. */
  BUTTON = 'BUTTON',
  /** A link: read `{ text, href }`, acted on by `click`. */
  LINK = 'LINK',
  /** A text field: read `{ value, invalid, error, enabled }`, acted on by `fill` and `clear`. */
  TEXTBOX = 'TEXTBOX',
  /** A checkbox or a switch: read `{ label, checked, enabled }`, acted on by `check` and `uncheck`. */
  CHECKBOX = 'CHECKBOX',
  /** A group of radio buttons: read `{ label, chosen, options, enabled }`, acted on by `choose`. */
  RADIOGROUP = 'RADIOGROUP',
}

export const KIND_ICON: Readonly<Record<Kind, string>> = {
  [Kind.TOASTER]: '🔔',
  [Kind.SECTION]: '▤',
  [Kind.ELEMENT]: '▢',
  [Kind.DIALOG]: '▭',
  [Kind.LIST]: '☰',
  [Kind.TABLE]: '▦',
  [Kind.ALERT]: '⚠',
  [Kind.TOOLTIP]: '💬',
  [Kind.DROPDOWN]: '▾',
  [Kind.TABS]: '⇆',
  [Kind.MENU]: '≡',
  [Kind.DISCLOSURE]: '⌄',
  [Kind.BUTTON]: '👆',
  [Kind.LINK]: '🔗',
  [Kind.TEXTBOX]: '✎',
  [Kind.CHECKBOX]: '☑',
  [Kind.RADIOGROUP]: '◉',
};

/** The kinds a gesture is the very point of: what a refusal hides or disables. */
export const ACTION_KINDS: readonly Kind[] = [Kind.BUTTON, Kind.LINK];

/** The kinds declared as one element, which a reading finds once on screen: several is a declaration to make precise. */
export const SINGLE_ELEMENT_KINDS = [Kind.BUTTON, Kind.LINK, Kind.TEXTBOX, Kind.CHECKBOX, Kind.RADIOGROUP, Kind.DROPDOWN] as const satisfies readonly Kind[];

export type SingleKind = (typeof SINGLE_ELEMENT_KINDS)[number];
