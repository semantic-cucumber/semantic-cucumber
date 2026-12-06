import type { ServedFileFacts } from '@semantic-cucumber/system';

export type ServedResponse =
  | { readonly kind: 'none' }
  | { readonly kind: 'json'; readonly text: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'file'; readonly file: ServedFileFacts }
  | { readonly kind: 'uncaptured' };

export interface ServedFacts {
  readonly status: number | string | null | undefined;
  /** The body as the run kept it: its text, or already decoded by an older run. */
  readonly text: unknown;
  readonly file?: ServedFileFacts;
}

/** Written once for every screen that shows an answer: a 404 and a 503 without a body read alike, a file never as "no body". */
export function servedResponseOf({ status, text, file }: ServedFacts): ServedResponse {
  if (file !== undefined) return { kind: 'file', file };
  if (text === undefined || text === null) return status === null || status === undefined ? { kind: 'uncaptured' } : { kind: 'none' };
  if (typeof text !== 'string') return { kind: 'json', text: JSON.stringify(text, null, 2) };
  if (text === '') return { kind: 'none' };
  try {
    return { kind: 'json', text: JSON.stringify(JSON.parse(text), null, 2) };
  } catch {
    return { kind: 'text', text };
  }
}
