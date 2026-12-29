/** Every value a file of a run keeps, at any depth, those of a JSON text kept inside a string too. */
export function keptValuesIn(content: unknown): unknown[] {
  if (typeof content === 'string') return [content, ...valuesOfText(content)];
  if (typeof content !== 'object' || content === null) return [content];
  return [content, ...Object.values(content).flatMap(keptValuesIn)];
}

/** What is kept under a field, wherever it is: a value left readable shows here whatever the file wraps it in. */
export function keptUnder(content: unknown, field: string): unknown[] {
  return keptValuesIn(content).flatMap((value) => (typeof value === 'object' && value !== null && Object.hasOwn(value, field) ? [(value as Record<string, unknown>)[field]] : []));
}

function valuesOfText(text: string): unknown[] {
  if (!/^\s*[[{]/.test(text)) return [];
  try {
    return keptValuesIn(JSON.parse(text));
  } catch {
    return [];
  }
}
