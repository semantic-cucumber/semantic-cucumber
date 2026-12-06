import { httpCodeToneOf, type HttpCodeTone } from '../../../../../../../ui/http-code-tone';
import { calledUrlOf, recordedFile, recordedStatus } from '../../../../../../../../model/facts/run/call-samples';
import { servedResponseOf, type ServedResponse } from '../../../../../../../../model/judgements/project/http-answers/served-response';
import { catalogText, listed, type ViewText, type CatalogText } from '../../../../../../../../support/view-text';

/** A cell of a table: empty, a value written on a line, or an object written as a block. */
export type PayloadCell = null | { readonly text: string; readonly block?: true };

export interface RequestLine {
  readonly method: string;
  readonly url: string;
  readonly status?: { readonly code: string | number; readonly tone: HttpCodeTone };
  readonly body: string | null;
}

export type SampleShown = { readonly kind: 'raw'; readonly text: string } | ({ readonly kind: 'request'; readonly response: ViewText | null } & RequestLine);

/** How the samples of an effect read: decided on all of them, a table needing every row. */
export type SamplesView =
  | { readonly kind: 'requests'; readonly groups: readonly { readonly head: CatalogText; readonly requests: readonly RequestLine[]; readonly response: ViewText | null }[] }
  | { readonly kind: 'changes'; readonly records: readonly { readonly index: number | null; readonly fields: readonly { readonly field: string; readonly before: PayloadCell; readonly after: PayloadCell; readonly changed: boolean }[] }[] }
  | { readonly kind: 'table'; readonly transposed: boolean; readonly columns: readonly string[]; readonly headers: readonly string[]; readonly rows: readonly (readonly PayloadCell[])[] }
  | { readonly kind: 'samples'; readonly items: readonly SampleShown[] };

/** An effect as its payload's dialog reads it. */
export interface PayloadEffect {
  readonly system: string;
  readonly summary?: string;
  readonly change?: { readonly kind: string; readonly count?: number; readonly delta?: number; readonly created?: number; readonly updated?: number; readonly removed?: number };
  readonly description?: string;
  readonly capture?: string;
  readonly samples?: readonly string[];
  readonly example?: { readonly scenario: string; readonly feature: string; readonly label?: string };
  readonly producers?: readonly { readonly scenario: string; readonly feature: string; readonly label?: string }[];
}

export interface SystemLabel {
  readonly trunk: string;
  readonly leaf: string | null;
}

/** What the dialog of a payload shows, one entry per effect. */
export interface PayloadView {
  readonly effects: readonly {
    readonly system: SystemLabel;
    readonly change: ViewText;
    readonly description?: string;
    readonly provenance?: { readonly example: string; readonly feature: string; readonly others: { readonly summary: CatalogText; readonly names: readonly string[] } | null };
    readonly capture?: { readonly src: string; readonly alt: CatalogText };
    readonly samples: SamplesView;
  }[];
}

const STATE_CHANGE_KEYS = [
  ['created', 'effect.created'],
  ['updated', 'effect.updated'],
  ['removed', 'effect.removedRows'],
] as const;

export function changeSaidOf(effect: Pick<PayloadEffect, 'summary' | 'change'>): ViewText {
  // A run recorded by an older version carries its summary already written: it is shown as it is.
  if (effect.summary !== undefined) return effect.summary;
  const change = effect.change ?? { kind: 'moved' };
  if (change.kind === 'entries') return { key: 'effect.entries', params: { count: change.count ?? 0 } };
  if (change.kind === 'keptNow') return change.count === undefined ? { key: 'effect.keptNow' } : { key: 'effect.keptNowEntries', params: { count: change.count } };
  if (change.kind === 'noLongerKept') return { key: 'effect.noLongerKept' };
  if (change.kind === 'answer') return { key: 'effect.answer' };
  if (change.kind === 'countChange') return (change.delta ?? 0) > 0 ? { key: 'effect.added', params: { count: change.delta ?? 0 } } : { key: 'effect.removed', params: { count: Math.abs(change.delta ?? 0) } };
  if (change.kind === 'state') return listed(STATE_CHANGE_KEYS.filter(([field]) => (change[field] ?? 0) > 0).map(([field, key]) => ({ key, params: { count: change[field] ?? 0 } }) as CatalogText), 'comma');
  return { key: change.kind === 'contentChanged' ? 'effect.contentChanged' : 'effect.moved' };
}

export function systemLabelOf(system: string): SystemLabel {
  if (system.startsWith('dom:')) {
    const at = system.lastIndexOf('::');
    return at < 0 ? { trunk: system.slice(4), leaf: null } : { trunk: system.slice(0, at), leaf: system.slice(at + 2) };
  }
  const at = system.lastIndexOf(' → ');
  return at < 0 ? { trunk: system, leaf: null } : { trunk: system.slice(0, at), leaf: system.slice(at + 3) };
}

type Recorded = Readonly<Record<string, unknown>>;

/** A text read as JSON and indented, else as it is: a request's body is a string, indented rather than left escaped. */
function shapedText(text: unknown): string {
  try {
    return JSON.stringify(JSON.parse(String(text)), null, 2);
  } catch {
    return String(text);
  }
}

function parsedSample(sample: string): unknown {
  try {
    return JSON.parse(sample) as unknown;
  } catch {
    return undefined;
  }
}

function isRecordedCall(value: unknown): value is Recorded {
  return typeof value === 'object' && value !== null && typeof (value as Recorded).method === 'string' && typeof (value as Recorded).url === 'string';
}

/** A call as it went: its body arrives decoded, its text beside it. */
function asSent(call: Recorded): Recorded {
  return { ...call, body: call.bodyText ?? call.body, responseBody: call.responseBodyText ?? call.responseBody };
}

function requestLineOf(call: Recorded): RequestLine {
  const status = recordedStatus(call);
  return {
    method: call.method as string,
    url: calledUrlOf(call) as string,
    ...(status === undefined ? {} : { status: { code: status, tone: httpCodeToneOf(status) } }),
    body: call.body ? shapedText(call.body) : null,
  };
}

function servedOf(call: Recorded): ServedResponse {
  return servedResponseOf({ status: recordedStatus(call), text: call.responseBody, file: recordedFile(call) });
}

function shownResponseOf(call: Recorded): ViewText | null {
  const served = servedOf(call);
  if (served.kind === 'file') return catalogText('box.servedFile', { name: served.file.name, type: served.file.contentType, size: served.file.size });
  return call.responseBody && call.responseBody !== '{}' && call.responseBody !== '' ? shapedText(call.responseBody) : null;
}

function answerKeyOf(call: Recorded): string {
  const served = servedOf(call);
  const answer = served.kind === 'file' ? `${served.file.name}|${served.file.contentType}|${served.file.size}` : String(call.responseBody ?? '');
  return `${String(recordedStatus(call) ?? '')}|${served.kind}|${answer}`;
}

function cellOf(value: unknown, block: boolean): PayloadCell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return block ? { text: JSON.stringify(value, null, 2), block: true } : { text: JSON.stringify(value) };
  return { text: String(value) };
}

/** Flat rows as a table: the sequence's rows written read so, whatever their number. */
export function rowsTableOf(rows: readonly Readonly<Record<string, unknown>>[]): Extract<SamplesView, { kind: 'table' }> {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const transposed = rows.length <= 2 && columns.length > rows.length;
  return {
    kind: 'table',
    transposed,
    columns,
    headers: transposed && rows.length > 1 ? rows.map((_row, at) => `#${at + 1}`) : [],
    rows: rows.map((row) => columns.map((column) => cellOf(row[column], true))),
  };
}

export function samplesViewOf(samples: readonly string[] | undefined): SamplesView {
  const all = samples ?? [];
  const parsed = all.map(parsedSample);
  const isObject = (value: unknown): value is Recorded => typeof value === 'object' && value !== null;
  if (all.length > 0 && parsed.every(isRecordedCall)) {
    if (all.length > 1) return { kind: 'requests', groups: requestGroupsOf((parsed as Recorded[]).map(asSent)) };
  } else if (all.length > 0 && parsed.every((value) => isObject(value) && isObject(value.before) && isObject(value.after))) {
    return {
      kind: 'changes',
      records: (parsed as Recorded[]).map((change, at) => {
        const before = change.before as Recorded;
        const after = change.after as Recorded;
        return {
          index: parsed.length > 1 ? at + 1 : null,
          fields: [...new Set([...Object.keys(before), ...Object.keys(after)])].map((field) => ({
            field,
            before: cellOf(before[field], false),
            after: cellOf(after[field], false),
            changed: JSON.stringify(before[field]) !== JSON.stringify(after[field]),
          })),
        };
      }),
    };
  } else if (all.length > 0 && parsed.every((value) => isObject(value) && !Array.isArray(value))) {
    return rowsTableOf(parsed as Recorded[]);
  }
  return { kind: 'samples', items: all.map(sampleShownOf) };
}

function sampleShownOf(sample: string): SampleShown {
  const parsed = parsedSample(sample);
  if (parsed === undefined) return { kind: 'raw', text: sample };
  if (!isRecordedCall(parsed)) return { kind: 'raw', text: shapedText(sample) };
  const call = asSent(parsed);
  return { kind: 'request', ...requestLineOf(call), response: shownResponseOf(call) };
}

// Several calls that got the same answer show it once, with their number: « distinct » when their requests differ.
function requestGroupsOf(calls: readonly Recorded[]): Extract<SamplesView, { kind: 'requests' }>['groups'] {
  const groups = new Map<string, Recorded[]>();
  for (const call of calls) {
    const key = answerKeyOf(call);
    groups.set(key, [...(groups.get(key) ?? []), call]);
  }
  return [...groups.values()].map((group) => {
    const seen = new Set<string>();
    const distinct = group.filter((call) => {
      const key = `${String(call.method)} ${String(call.url)} ${String(call.body || '')}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { head: { key: distinct.length > 1 ? 'box.distinctCallsAnswered' : 'box.callsAnswered', params: { count: group.length } }, requests: distinct.map(requestLineOf), response: shownResponseOf(group[0]!) };
  });
}

export function payloadViewOf(effects: readonly PayloadEffect[]): PayloadView {
  return {
    effects: effects.map((effect) => ({
      system: systemLabelOf(effect.system),
      change: changeSaidOf(effect),
      ...(effect.description ? { description: effect.description } : {}),
      ...(effect.example ? { provenance: provenanceOf(effect.example, effect.producers ?? []) } : {}),
      ...(effect.capture ? { capture: { src: effect.capture, alt: { key: 'box.captureAlt', params: { system: effect.system } } } } : {}),
      samples: samplesViewOf(effect.samples),
    })),
  };
}

// The scenario the rows shown come from, and the others that produce the same effect: named, never summed up.
function provenanceOf(example: NonNullable<PayloadEffect['example']>, producers: NonNullable<PayloadEffect['producers']>): NonNullable<PayloadView['effects'][number]['provenance']> {
  const others = producers.filter((producer) => !(producer.scenario === example.scenario && producer.feature === example.feature));
  return {
    example: example.label || example.scenario,
    feature: example.feature,
    others: others.length === 0 ? null : { summary: { key: 'box.alsoObserved', params: { count: others.length } }, names: others.map((producer) => producer.label || producer.scenario) },
  };
}
