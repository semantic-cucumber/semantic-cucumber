/**
 * The class of a button of a switch: `on` while chosen; once it was, an empty class, as `classList.toggle` leaves it;
 * none before.
 */
export function switchClass(chosen: boolean, everChosen: boolean): string | undefined {
  if (chosen) return 'on';
  return everChosen ? '' : undefined;
}
