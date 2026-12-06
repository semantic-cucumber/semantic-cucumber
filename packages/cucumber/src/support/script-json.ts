/**
 * A value written as JSON into a script element. A script ends on `</script` followed by a space, a `/` or a `>`, and
 * `<!--<script` keeps its real end from closing it: with no `<` left, no data a user typed can do either. `&` is
 * spelled too, since happy-dom, which the tests render in, decodes entities in a script where no browser does.
 */
export function embedJsonInScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/&/g, '\\u0026');
}
