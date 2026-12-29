import { withoutSecrets } from './sensitive-values';

const JSON_OPENING = /[{["]/;
// A quote or a bracket alone is ordinary in XML, a form or a multipart body: JSON opens the text, or a brace or a bracket with its quote.
const SHAPED_LIKE_JSON = /^\s*[{["]|[{[]\s*"/;

/**
 * How an error tells a text that should have been JSON and does not parse. No masking can be trusted on broken JSON, so
 * nothing is quoted from its first brace, bracket or quote on: an HTML error page or a plain text still shows its start.
 */
export function describedUnreadable(text: string, shownLength: number, error?: unknown): string {
  const opening = text.search(JSON_OPENING);
  const quotable = opening === -1 ? text : text.slice(0, opening);
  if (quotable.trim() === '') return describedWithoutQuoting(text, error);
  const masked = withoutSecrets(quotable);
  const cut = quotable.length < text.length || masked.length > shownLength;
  return `It starts with ${JSON.stringify(cut ? `${masked.slice(0, shownLength)}…` : masked)}.`;
}

/** A text an error shows as it was sent: masked, or only what stands before the JSON of a broken one. */
export function publishedSentText(text: string): string {
  return SHAPED_LIKE_JSON.test(text) && !parses(text) ? describedUnreadable(text, text.length) : withoutSecrets(text);
}

function parses(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

// The message of the parser quotes the text: only the position it gives is kept.
function describedWithoutQuoting(text: string, error?: unknown): string {
  const position = /at position (\d+)/.exec(error instanceof Error ? error.message : '')?.[1];
  const stop = position === undefined ? '' : ` Reading stops at position ${position}.`;
  return `It has ${text.length} characters and opens like JSON.${stop} It is not quoted here, since it may hold a secret.`;
}
