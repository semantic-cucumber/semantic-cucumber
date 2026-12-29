import type { CheckVerb } from '../../../vocabulary/steps/fact-verbs';
import type { SemanticOperation } from '../../../vocabulary/steps/convention';

export interface HeldTarget {
  readonly system: string;
  readonly slice?: string;
  readonly operation?: string;
  readonly subject?: string;
}

export interface HeldCheck {
  readonly verb: CheckVerb;
  /** Empty for what no view holds, a page's element for one. */
  readonly targets: readonly HeldTarget[];
  readonly absent?: true;
}

export interface HeldPhrase {
  readonly phrase: string;
  readonly operation: SemanticOperation;
  readonly facets: readonly (readonly HeldTarget[])[];
  readonly checks: readonly HeldCheck[];
}

export interface HeldOperation {
  readonly description: string;
  readonly kind: 'command' | 'query';
  readonly route?: { readonly method: string; readonly path: string };
}

export interface HeldView {
  readonly system: string;
  readonly family?: string;
  readonly backend?: string;
  readonly slices?: Readonly<Record<string, string>>;
  readonly topics?: readonly string[];
  readonly messages?: Readonly<Record<string, string>>;
  readonly operations?: Readonly<Record<string, HeldOperation>>;
}

export interface HeldSystems {
  readonly views: readonly HeldView[];
  readonly phrases: readonly HeldPhrase[];
}

export function mergeHeldSystems(all: readonly (HeldSystems | undefined)[]): HeldSystems | undefined {
  const held = all.filter((one): one is HeldSystems => one !== undefined);
  if (held.length === 0) return undefined;
  return {
    views: mergedBy(held.flatMap(({ views }) => views), (view) => view.system, mergedViews),
    phrases: mergedBy(held.flatMap(({ phrases }) => phrases), ({ phrase, operation }) => JSON.stringify([operation, phrase]), mergedPhrases),
  };
}

function mergedBy<Item>(items: readonly Item[], keyOf: (item: Item) => string, merge: (known: Item, other: Item) => Item): Item[] {
  const byKey = new Map<string, Item>();
  for (const item of items) {
    const known = byKey.get(keyOf(item));
    byKey.set(keyOf(item), known === undefined ? item : merge(known, item));
  }
  return [...byKey.values()];
}

function mergedViews(known: HeldView, other: HeldView): HeldView {
  const slices = { ...other.slices, ...known.slices };
  const messages = { ...other.messages, ...known.messages };
  const operations = { ...other.operations, ...known.operations };
  const topics = [...new Set([...(known.topics ?? []), ...(other.topics ?? [])])];
  return {
    ...other,
    ...known,
    ...(Object.keys(slices).length === 0 ? {} : { slices }),
    ...(topics.length === 0 ? {} : { topics }),
    ...(Object.keys(messages).length === 0 ? {} : { messages }),
    ...(Object.keys(operations).length === 0 ? {} : { operations }),
  };
}

function mergedPhrases(known: HeldPhrase, other: HeldPhrase): HeldPhrase {
  return {
    ...known,
    facets: mergedByRank(known.facets, other.facets, mergedTargets),
    checks: mergedByRank(known.checks, other.checks, mergedChecks),
  };
}

function mergedChecks(check: HeldCheck, more: HeldCheck): HeldCheck {
  return { ...check, targets: mergedTargets(check.targets, more.targets), ...(more.absent === true ? { absent: true as const } : {}) };
}

function mergedByRank<Item>(known: readonly Item[], other: readonly Item[], merge: (known: Item, other: Item) => Item): Item[] {
  const merged = known.map((item, rank) => (rank < other.length ? merge(item, other[rank]!) : item));
  return [...merged, ...other.slice(known.length)];
}

function mergedTargets(known: readonly HeldTarget[], other: readonly HeldTarget[]): HeldTarget[] {
  return mergedBy([...known, ...other], (target) => JSON.stringify([target.system, target.slice, target.operation, target.subject]), (first) => first);
}
