/** The prefixes of the lines a run writes for its readers (the page's console, an IDE), between its console text. */
export const RUN_STREAM_MARKERS = {
  scenario: '@@SCN@@',
  step: '@@STEP@@',
  failure: '@@FAIL@@',
  plan: '@@PLAN@@',
  phase: '@@PHASE@@',
  environment: '@@ENV@@',
} as const;

export type RunStreamKind = keyof typeof RUN_STREAM_MARKERS;

export function markedLine(kind: RunStreamKind, payload: unknown): string {
  return `${RUN_STREAM_MARKERS[kind]}${JSON.stringify(payload)}`;
}

/** What a line of this kind carries; undefined for a line of another kind. A marked line that is no JSON throws. */
export function markedPayload(kind: RunStreamKind, line: string): unknown {
  const marker = RUN_STREAM_MARKERS[kind];
  return line.startsWith(marker) ? JSON.parse(line.slice(marker.length)) : undefined;
}
