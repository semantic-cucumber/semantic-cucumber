/** The keys of a `semantic-cucumber.json`, refused with the file named when it is not a JSON object. */
export function parseConfiguration(file: string, text: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${file} is not valid JSON: fix it, or remove it, then declare again.`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error(`${file} is not a JSON object.`);
  return parsed as Record<string, unknown>;
}

/** An entry after the last key, with the file's own indentation. */
export function withEntryAppended(text: string, entry: string): string {
  const closing = text.lastIndexOf('}');
  const before = text.slice(0, closing).replace(/\s*$/, '');
  const indent = /\n([ \t]+)"/.exec(text)?.[1] ?? '  ';
  const separator = before.endsWith('{') ? '' : ',';
  return `${before}${separator}\n${indent}${entry}\n${text.slice(closing)}`;
}
