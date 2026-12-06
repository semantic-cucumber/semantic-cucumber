import { calledUrlOf, recordedFile, recordedText } from '../../../../../../../model/facts/run/call-samples';
import { servedResponseOf, type ServedResponse } from '../../../../../../../model/judgements/project/http-answers/served-response';

/** One call a mock served, as the comparator reads it: the request, then the status and body answered. */
export interface ServedExchange {
  readonly method: string;
  readonly url: string;
  readonly requestBody: string | null;
  readonly status: number | null;
  readonly body: ServedResponse;
}

/** The words the comparator writes where a body has no text of its own. */
export interface ExchangeLabels {
  readonly noBody: string;
  readonly nonJson: string;
  readonly uncaptured: string;
  /** `{name}`, `{type}` and `{size}` left in. */
  readonly servedFile: string;
}

/** None for a sample that is not a recorded call. */
export function servedExchangeOf(sample: string | undefined): ServedExchange | null {
  const recorded = parsedObject(sample);
  if (recorded === null || typeof recorded['method'] !== 'string' || typeof recorded['url'] !== 'string') return null;
  const status = typeof recorded['responseStatus'] === 'number' ? recorded['responseStatus'] : null;
  const sent = recordedText(recorded, 'body');
  return {
    method: recorded['method'],
    url: calledUrlOf(recorded) as string,
    requestBody: typeof sent === 'string' && sent !== '' ? sent : null,
    status,
    body: servedResponseOf({ status, text: recordedText(recorded, 'responseBody'), file: recordedFile(recorded) }),
  };
}

/** Two answers are the same only with the same status and the same body: a 404 and a 503 without a body differ. */
export function responseKey(exchange: ServedExchange): string {
  const body = exchange.body;
  const said = body.kind === 'file' ? `${body.file.name}\u0000${body.file.contentType}\u0000${body.file.size}` : 'text' in body ? body.text : '';
  return `${exchange.status ?? ''}\u0000${body.kind}\u0000${said}`;
}

/** The exchange written line by line, the request above the answer, for a side by side diff. */
export function exchangeLines(exchange: ServedExchange, labels: ExchangeLabels): string {
  const request = [`${exchange.method} ${exchange.url}`, ...(exchange.requestBody === null ? [] : [prettyJson(exchange.requestBody)])];
  const answer = [`→ ${exchange.status ?? '?'}`, bodyText(exchange.body, labels)];
  return [...request, '', ...answer].join('\n');
}

function bodyText(body: ServedResponse, labels: ExchangeLabels): string {
  if (body.kind === 'json') return body.text;
  if (body.kind === 'text') return `(${labels.nonJson})\n${body.text}`;
  if (body.kind === 'file') return `(${labels.servedFile.replace('{name}', body.file.name).replace('{type}', body.file.contentType).replace('{size}', String(body.file.size))})`;
  return `(${body.kind === 'none' ? labels.noBody : labels.uncaptured})`;
}

function prettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function parsedObject(sample: string | undefined): Record<string, unknown> | null {
  if (sample === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(sample);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What the comparison of two mocks shows: its title, the two heads and the lines side by side. */
export interface ApiComparisonScreen {
  readonly title: string;
  readonly headings: readonly [string, string];
  readonly rows: readonly SideBySideRow[];
}

export function apiComparisonScreenOf(
  base: { readonly title: string; readonly sample: string | undefined },
  other: { readonly title: string; readonly sample: string | undefined },
  labels: ExchangeLabels,
): ApiComparisonScreen {
  const linesOf = (sample: string | undefined): string => {
    const exchange = servedExchangeOf(sample);
    return exchange === null ? '' : exchangeLines(exchange, labels);
  };
  return { title: base.title, headings: [base.title, other.title], rows: sideBySide(linesOf(base.sample), linesOf(other.sample)) };
}


export interface SideBySideRow {
  readonly left: string;
  readonly right: string;
  readonly leftTone: 'ctx' | 'del' | 'nil';
  readonly rightTone: 'ctx' | 'add' | 'nil';
}

/** Two exchanges line by line, removals on the left and additions on the right: the reading of a merge request diff. */
export function sideBySide(leftText: string, rightText: string): SideBySideRow[] {
  const rows: SideBySideRow[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = (): void => {
    for (let rank = 0; rank < Math.max(removed.length, added.length); rank++) {
      const left = removed[rank];
      const right = added[rank];
      rows.push({ left: left ?? '', right: right ?? '', leftTone: left === undefined ? 'nil' : 'del', rightTone: right === undefined ? 'nil' : 'add' });
    }
    removed = [];
    added = [];
  };
  for (const change of lineChanges(leftText.split('\n'), rightText.split('\n'))) {
    if (change.kind === 'same') {
      flush();
      rows.push({ left: change.line, right: change.line, leftTone: 'ctx', rightTone: 'ctx' });
    } else if (change.kind === 'removed') removed.push(change.line);
    else added.push(change.line);
  }
  flush();
  return rows;
}

interface LineChange {
  readonly kind: 'same' | 'removed' | 'added';
  readonly line: string;
}

/** The changes from one list of lines to the other along their longest common subsequence, a removal first at a tie. */
function lineChanges(left: readonly string[], right: readonly string[]): LineChange[] {
  const common = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  for (let leftIndex = left.length - 1; leftIndex >= 0; leftIndex--) {
    for (let rightIndex = right.length - 1; rightIndex >= 0; rightIndex--) {
      common[leftIndex]![rightIndex] =
        left[leftIndex] === right[rightIndex] ? common[leftIndex + 1]![rightIndex + 1]! + 1 : Math.max(common[leftIndex + 1]![rightIndex]!, common[leftIndex]![rightIndex + 1]!);
    }
  }
  const changes: LineChange[] = [];
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      changes.push({ kind: 'same', line: left[leftIndex]! });
      leftIndex++;
      rightIndex++;
    } else if (common[leftIndex + 1]![rightIndex]! >= common[leftIndex]![rightIndex + 1]!) changes.push({ kind: 'removed', line: left[leftIndex++]! });
    else changes.push({ kind: 'added', line: right[rightIndex++]! });
  }
  while (leftIndex < left.length) changes.push({ kind: 'removed', line: left[leftIndex++]! });
  while (rightIndex < right.length) changes.push({ kind: 'added', line: right[rightIndex++]! });
  return changes;
}
