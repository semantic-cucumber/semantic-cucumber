const ACTIVATED_BY_KEY: ReadonlyMap<string, readonly string[]> = new Map([
  ['Enter', ['link', 'button', 'tab', 'menuitem']],
  // A browser scrolls the page on Space over a link: only a control takes it.
  [' ', ['button', 'checkbox', 'radio', 'switch', 'tab', 'menuitem']],
]);

// A key held with a modifier is not in the table: its effect depends on the screen, so it touches nothing.
export function activatesByKey(key: string, role: string): boolean {
  const pressed = key === 'Space' ? ' ' : key;
  return ACTIVATED_BY_KEY.get(pressed)?.includes(role) === true;
}
