import { SQL_WRITE_VERBS } from './sql-statement';

/** The structural part of a run effect (observed, consumed or silent) this module reads. */
export interface RecordedEffect {
  readonly system: string;
  readonly systemKey?: string;
  readonly samples: readonly string[];
}

export type EffectChannel = 'observed' | 'consumed' | 'silent';

/** Points at an effect of the scenario's run rather than copying its payload into the view. */
export interface EffectReference {
  readonly channel: EffectChannel;
  readonly index: number;
}

export interface ScenarioEffects {
  readonly observed: readonly RecordedEffect[];
  readonly consumed: readonly RecordedEffect[];
  readonly silent: readonly RecordedEffect[];
}

interface LocatedEffect {
  readonly reference: EffectReference;
  readonly effect: RecordedEffect;
}

function locate(effects: ScenarioEffects, order: readonly EffectChannel[]): LocatedEffect[] {
  return order.flatMap((channel) =>
    effects[channel].map((effect, index) => ({ reference: { channel, index }, effect })),
  );
}

// The box's own reading order of a run's payloads.
const BOX_ORDER: readonly EffectChannel[] = ['observed', 'consumed', 'silent'];
// Requests are sought in the measured effects first, the ones nobody asserted last.
const REQUEST_ORDER: readonly EffectChannel[] = ['observed', 'silent', 'consumed'];

/** A recorded request sample (`{ url, method, … }`) for exactly this call: method + concrete path. */
export function sampleMatchesCall(sample: string, method: string | undefined, path: string | undefined): boolean {
  let request: { url?: unknown; method?: unknown };
  try {
    request = JSON.parse(sample);
  } catch {
    return false;
  }
  const url = String(request.url ?? '').split('?')[0];
  const methodMatches = !method || String(request.method ?? '').toUpperCase() === method;
  return methodMatches && !!path && url === path;
}

export interface RequestEffect extends LocatedEffect {
  /** The matched sample, parsed — its body carries what the call sent (a mail's recipients…). */
  readonly request: { readonly body?: unknown } | undefined;
}

/**
 * The run effect that recorded this very call. It is what recognizes an outbox call (mail,
 * sms…): its operations have no route, but the runtime asserted `{ url, method, body }`.
 */
export function findRequestEffect(
  effects: ScenarioEffects,
  method: string | undefined,
  path: string | undefined,
): RequestEffect | undefined {
  for (const located of locate(effects, REQUEST_ORDER)) {
    for (const sample of located.effect.samples) {
      if (!sampleMatchesCall(sample, method, path)) continue;
      try {
        return { ...located, request: JSON.parse(sample) };
      } catch {
        return { ...located, request: undefined };
      }
    }
  }
  return undefined;
}

/** The canonical `backend:name` identity wins; older frozen models only carry the label. */
export function belongsToSystem(effect: RecordedEffect, system: string): boolean {
  if (effect.systemKey) return effect.systemKey === system;
  return effect.system === system || effect.system.startsWith(`${system}:`);
}

/** The payloads of a declared system, narrowed to this operation when one matches; never nothing. */
export function declaredSystemEffects(
  effects: ScenarioEffects,
  system: string,
  method: string | undefined,
  path: string | undefined,
): EffectReference[] {
  const bySystem = locate(effects, BOX_ORDER).filter(({ effect }) => belongsToSystem(effect, system));
  const byOperation = bySystem.filter(({ effect }) =>
    effect.samples.some((sample) => sampleMatchesCall(sample, method, path)),
  );
  return (byOperation.length > 0 ? byOperation : bySystem).map(({ reference }) => reference);
}

/** A socket.io push: the WebSocket driver keyed the frame the client really got `ws:<event>`. */
export function pushedFrameEffects(effects: ScenarioEffects, eventName: string): EffectReference[] {
  const key = `ws:${eventName}`;
  return locate(effects, BOX_ORDER)
    .filter(({ effect }) => String(effect.systemKey || effect.system || '').split(/ → | \/ /).includes(key))
    .map(({ reference }) => reference);
}

// `merge` is left out: create or update depending on the row, so narrowing would guess.
const CHANGESET_OF_VERB: Readonly<Record<string, string>> = { insert: 'created', update: 'updated', delete: 'removed' };

/**
 * The box change-set a SQL write produced on its table, narrowed to the verb's own change-set
 * (INSERT → created…). The database key may sit under a group (`domain / db:schema.table.op`).
 */
export function tableWriteEffects(effects: ScenarioEffects, verb: string, table: string): EffectReference[] {
  if (!SQL_WRITE_VERBS.includes(verb)) return [];
  const changeset = CHANGESET_OF_VERB[verb];
  return locate(effects, BOX_ORDER)
    .filter(({ effect }) => {
      const system = (effect.system || effect.systemKey || '').toLowerCase();
      const name = table.split('.').pop() ?? table;
      if (!(system.includes('db:') && system.includes(`.${name}`))) return false;
      if (changeset === undefined) return true;
      // An aggregated key without change-set cannot be told apart: kept rather than lost.
      const hasChangeset = /\.(created|updated|removed)(\b|$)/.test(system);
      return hasChangeset ? system.includes(`.${changeset}`) : true;
    })
    .map(({ reference }) => reference);
}

/** The operation leaf of an effect (`mail:outbox → orderConfirmation` → `orderConfirmation`). */
export function operationLeaf(effect: RecordedEffect): string {
  const parts = String(effect.system || effect.systemKey || '')
    .split(/ → | \/ |:/)
    .filter(Boolean);
  return parts[parts.length - 1] || 'mail';
}

/**
 * The effects whose samples hold the very rows an INSERT wrote: tied by what was written, whatever name the
 * view gives its table (`events` for `audit.order_events`). A sample may carry more columns than the statement set.
 */
export function rowsWriteEffects(effects: ScenarioEffects, rows: readonly Record<string, unknown>[]): EffectReference[] {
  return locate(effects, BOX_ORDER)
    .filter(({ effect }) => String(effect.system || effect.systemKey || '').toLowerCase().includes('db:'))
    .filter(({ effect }) => rows.some((row) => effect.samples.some((sample) => holdsRow(sample, row))))
    .map(({ reference }) => reference);
}

function holdsRow(sample: string, row: Readonly<Record<string, unknown>>): boolean {
  let written: unknown;
  try {
    written = JSON.parse(sample);
  } catch {
    return false;
  }
  if (typeof written !== 'object' || written === null) return false;
  const values = written as Record<string, unknown>;
  return Object.entries(row).every(([column, value]) => column in values && String(values[column]) === String(value));
}

/** The bus effects of a published topic: a bus view whose name ends with the topic's last word (`bus:orders`, `shop.orders`). */
export function publishedEffects(effects: ScenarioEffects, topic: string): EffectReference[] {
  const word = topic.split('.').pop()?.toLowerCase() ?? '';
  return locate(effects, BOX_ORDER)
    .filter(({ effect }) => {
      const system = String(effect.systemKey || effect.system || '').toLowerCase();
      return system.startsWith('bus:') && system.split(/[:.]/).includes(word);
    })
    .map(({ reference }) => reference);
}

/** How an arrow reads its effects: observed as soon as a phrase checked one, else silent, else consumed. */
export function readingOf(references: readonly EffectReference[]): EffectChannel | undefined {
  for (const channel of ['observed', 'silent', 'consumed'] as const) {
    if (references.some((reference) => reference.channel === channel)) return channel;
  }
  return undefined;
}
