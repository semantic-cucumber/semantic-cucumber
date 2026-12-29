import type { SuitePlayed } from '../../../configuration/project/run-filter';
import type { CapturedExchange, ScenarioRun } from './execution';
import type { CallTouch, MockTouch, ObservedScenario, SentMessage, Touch } from './observed-run';

type SampledField = { [Field in keyof ScenarioRun]-?: NonNullable<ScenarioRun[Field]> extends readonly { readonly samples: readonly string[] }[] ? Field : never }[keyof ScenarioRun];

// Every field that carries samples, or the compiler refuses: one left out would write JSON inside a string.
const SAMPLED_FIELDS: Readonly<Record<SampledField, true>> = {
  silentEffects: true,
  otherReactions: true,
  effectsWhileNotMigrated: true,
  observedEffects: true,
  screenReads: true,
  seededStates: true,
  consumedQueries: true,
  receivedEvents: true,
  staticCalls: true,
  unmockedQueries: true,
};
const SAMPLED = Object.keys(SAMPLED_FIELDS) as SampledField[];

/** What was seen of a system, its samples as values: JSON kept in a string would be read twice by whoever reads the file. */
type WithValues<Seen> = Omit<Seen, 'samples' | 'contents'> & { readonly samples: readonly unknown[]; readonly contents?: readonly unknown[] };

/** What the run that played a scenario played of the suite. */
export interface PlayedRun {
  readonly stack?: string;
  /** The tag filter the stacks and `--tags` put on the run, and the scenarios it was taken from. */
  readonly tags?: string;
  readonly declared?: number;
  readonly suite?: SuitePlayed;
}

type SampledValues = { readonly [Field in SampledField]?: readonly WithValues<NonNullable<ScenarioRun[Field]>[number]>[] };

/** A scenario's run as a file holds it: the names and the values the format promises, whatever the library calls them. */
export type PersistedRun = Omit<ScenarioRun, SampledField | 'requests' | 'sentMessages' | 'stack' | 'filter' | 'suitePlayed' | 'startedAt' | 'endedAt'> &
  SampledValues & {
    readonly played?: PlayedRun;
    readonly startedAt?: string;
    readonly endedAt?: string;
    readonly requests?: readonly (Omit<CapturedExchange, 'request' | 'response'> & { readonly request?: unknown; readonly response?: unknown })[];
    readonly sentMessages?: readonly (Omit<SentMessage, 'payload'> & { readonly payload?: unknown })[];
  };

export function persistedRunOf(run: ScenarioRun): PersistedRun {
  const { stack, filter, suitePlayed, startedAt, endedAt, ...kept } = run;
  const played: PlayedRun = { ...(stack === undefined ? {} : { stack }), ...filter, ...(suitePlayed === undefined ? {} : { suite: suitePlayed }) };
  return {
    ...inTheirPlace(kept, valueOf),
    ...(Object.keys(played).length === 0 ? {} : { played }),
    ...(startedAt === undefined ? {} : { startedAt: new Date(startedAt).toISOString() }),
    ...(endedAt === undefined ? {} : { endedAt: new Date(endedAt).toISOString() }),
    ...(run.observed === undefined ? {} : { observed: withRankedMocks(run.observed) }),
  } as PersistedRun;
}

export function runRead(persisted: PersistedRun): ScenarioRun {
  const { played, startedAt, endedAt, ...kept } = persisted;
  const { stack, tags, declared, suite } = played ?? {};
  return {
    ...inTheirPlace(kept, textOf),
    ...(stack === undefined ? {} : { stack }),
    ...(tags === undefined || declared === undefined ? {} : { filter: { tags, declared } }),
    ...(suite === undefined ? {} : { suitePlayed: suite }),
    ...(startedAt === undefined ? {} : { startedAt: Date.parse(startedAt) }),
    ...(endedAt === undefined ? {} : { endedAt: Date.parse(endedAt) }),
  } as ScenarioRun;
}

type Conversion = (content: unknown) => unknown;
type Fields = Readonly<Record<string, unknown>>;

/** Each content a run carries, converted where it lies. */
function inTheirPlace(run: Fields, convert: Conversion): Fields {
  const converted: Record<string, unknown> = { ...run };
  for (const field of SAMPLED) if (run[field] !== undefined) converted[field] = (run[field] as Fields[]).map((seen) => ({ ...seen, ...eachIn(seen, 'samples', convert), ...eachIn(seen, 'contents', convert) }));
  if (run['requests'] !== undefined) converted['requests'] = (run['requests'] as Fields[]).map((exchange) => ({ ...exchange, ...only(exchange, 'request', convert), ...only(exchange, 'response', convert) }));
  if (run['sentMessages'] !== undefined) converted['sentMessages'] = (run['sentMessages'] as Fields[]).map((message) => ({ ...message, ...only(message, 'payload', convert) }));
  return converted;
}

function eachIn(holder: Fields, field: string, convert: Conversion): Fields {
  return holder[field] === undefined ? {} : { [field]: (holder[field] as unknown[]).map(convert) };
}

function only(holder: Fields, field: string, convert: Conversion): Fields {
  return holder[field] === undefined ? {} : { [field]: convert(holder[field]) };
}

/**
 * The value a text writes, when writing it again gives that very text: a number past what JavaScript counts exactly, or
 * a text cut to its bound, would come back changed, and stays a text.
 */
function valueOf(text: unknown): unknown {
  if (typeof text !== 'string' || !/^[[{]/.test(text)) return text;
  try {
    const value: unknown = JSON.parse(text);
    return JSON.stringify(value) === text ? value : text;
  } catch {
    return text;
  }
}

function textOf(value: unknown): unknown {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The mock server names a mock by a new identifier at each run: its rank in the scenario tells it as well, and stays. */
function withRankedMocks(observed: ObservedScenario): ObservedScenario {
  const ranks = new Map<string, string>();
  const rankOf = (id: string): string => {
    if (!ranks.has(id)) ranks.set(id, String(ranks.size + 1));
    return ranks.get(id)!;
  };
  const ranked = (touch: Touch): Touch => {
    if (touch.kind === 'mock') return { ...touch, id: rankOf(touch.id) } satisfies MockTouch;
    if (touch.kind === 'call' && touch.servedBy !== undefined) return { ...touch, servedBy: { ...touch.servedBy, id: rankOf(touch.servedBy.id) } } satisfies CallTouch;
    return touch;
  };
  return { ...observed, steps: observed.steps.map((step) => ({ ...step, touched: step.touched.map(ranked) })) };
}
