/** The attribute that names the fields of the view an element shows: the guard of the page checks it. */
export function shownAt(...paths: readonly string[]): {
  readonly 'data-shown': string;
} {
  return { 'data-shown': paths.join(' ') };
}
