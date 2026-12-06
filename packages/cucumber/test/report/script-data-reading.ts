/** Names a user may type that end a script element early, or keep its real end from closing it. */
export const TRAPS_FOR_A_SCRIPT = ['a </script b', 'a </script/ b', 'a </SCRIPT> b', 'a <!--<script b', 'a </script> b', 'a </script ><!--<script b'];

/**
 * The data of the script element `id`, as a browser reads it: up to the first `</script` that ends it. A `<` left in
 * the data is refused outright, since `<!--<script` would keep the real end from closing the element.
 */
export function scriptDataIn(page: string, id: string): string {
  const opening = new RegExp(`<script[^>]*\\bid="${id}"[^>]*>`).exec(page);
  if (opening === null) throw new Error(`No script ${id} in the page.`);
  const start = opening.index + opening[0].length;
  const end = page.slice(start).search(/<\/script/i);
  const data = page.slice(start, end === -1 ? undefined : start + end);
  if (data.includes('<')) throw new Error(`The script ${id} holds a "<": ${data.slice(data.indexOf('<'), data.indexOf('<') + 30)}`);
  return data;
}

/** The data of every JSON script element of the page, each read as a browser reads it, then parsed. */
export function everyJsonScriptIn(page: string): unknown[] {
  return [...page.matchAll(/<script[^>]*type="application\/json"[^>]*\bid="([^"]+)"|<script[^>]*\bid="([^"]+)"[^>]*type="application\/json"/g)].map(
    (found) => JSON.parse(scriptDataIn(page, found[1] ?? found[2] ?? '')) as unknown,
  );
}
