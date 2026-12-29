/**
 * What a run decides alone, whatever the code: when it ran, how long it took, the trace it drew, and the replay it
 * recorded, whose frames hold the pixels of the browser and the prints of its DOM.
 */
const VOLATILE_KEYS: ReadonlySet<string> = new Set(['durationMs', 'startedAt', 'endedAt', 'traceId', 'spanId', 'parentSpanId', 'replay', 'replayNodes']);

/** What a run writes inside a text it keeps, a sample or a response: its dates, the identifiers it draws, its browser. */
const VOLATILE_TEXTS: readonly (readonly [RegExp, string])[] = [
  [/[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT/g, '<date>'],
  [/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?/g, '<time>'],
  [/\b00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]\b/g, '<traceparent>'],
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>'],
  [/\b[0-9a-f]{24}\b/g, '<object id>'],
  [/\b1[6-9]\d{11}\b/g, '<epoch>'],
  [/(?<=HeadlessChrome\/)[\d.]+/g, '<browser version>'],
  [/(?:\\*"[^"\\]+\\*";v=\\*"\d+\\*"(?:, )?)+/g, '<browser brands>'],
  [/scrypt\$[\w-]+\$[\w-]+/g, '<password hash>'],
];

function steadyText(text: string): string {
  return VOLATILE_TEXTS.reduce((steady, [volatile, said]) => steady.replace(volatile, said), text);
}

/**
 * A capture two runs of the same code write alike: keys sorted, what only a run decides left out. A text is kept, its
 * dates and drawn identifiers masked: the body a use case sends is what a change of its input would move.
 */
export function normalized(value: unknown): unknown {
  if (typeof value === 'string') return steadyText(value);
  if (value instanceof Set) return [...value].map((entry) => normalized(entry) ?? null);
  if (value instanceof Map) return normalized(Object.fromEntries(value));
  if (Array.isArray(value)) return value.map((entry) => normalized(entry) ?? null);
  if (typeof value === 'function' || value === undefined) return undefined;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => !VOLATILE_KEYS.has(key))
      .sort()
      .flatMap((key) => {
        const kept = normalized((value as Record<string, unknown>)[key]);
        return kept === undefined ? [] : [[steadyText(key), kept]];
      }),
  );
}
