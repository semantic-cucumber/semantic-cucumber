import { declaredViews, isApiOperation, routeOf, sourceOf, backendOf, Query, viewsBuiltLate, type RegisteredView } from '@semantic-cucumber/system/internal';
import type { HeldCheck, HeldOperation, HeldPhrase, HeldSystems, HeldTarget, HeldView } from '../../model/facts/run/held-systems';
import { callbackAssertsAbsence } from '../../vocabulary/steps/absence-reading';
import { notedTargets, type NotedCheck, type NotedTargets } from '../steps/noted-targets';
import { dataValuesOf, ownerOf } from './holding-view';

type View = { readonly name: string } & Readonly<Record<string, unknown>>;

export function heldSystemsOfSuite(
  registered: readonly RegisteredView[] = declaredViews(),
  noted: readonly NotedTargets[] = notedTargets(),
  late: readonly object[] = viewsBuiltLate(),
): HeldSystems | undefined {
  const views = [...registered.map(({ view }) => view), ...late] as View[];
  if (views.length === 0) return undefined;
  const onePerName = views.filter((view, rank) => views.findIndex((other) => other.name === view.name) === rank);
  return { views: onePerName.map(heldViewOf), phrases: noted.map((phrase) => heldPhraseOf(phrase, views)) };
}

function heldPhraseOf({ phrase, operation, facets, checks }: NotedTargets, views: readonly View[]): HeldPhrase {
  return {
    phrase,
    operation,
    facets: facets.map((target) => heldTargetsOf(target, views)),
    checks: checks.map((check) => heldCheckOf(check, views)),
  };
}

function heldCheckOf({ verb, target, callback }: NotedCheck, views: readonly View[]): HeldCheck {
  const absent = callback !== undefined && callbackAssertsAbsence(callback);
  return { verb, targets: heldTargetsOf(target, views), ...(absent ? { absent: true as const } : {}) };
}

function heldTargetsOf(target: unknown, views: readonly View[]): HeldTarget[] {
  if (typeof target !== 'object' || target === null) return [];
  const whole = views.find((view) => view === target);
  if (whole !== undefined) return [{ system: whole.name }];
  if (isApiOperation(target)) return [heldOperationTarget(target as unknown as { name: string; systemKey: string })];
  const source = sourceOf(target as Parameters<typeof sourceOf>[0]);
  if (source !== undefined) return heldTargetsOf(source, views);
  const owner = ownerOf(target, views);
  const { name } = target as { name?: unknown };
  if (owner !== undefined) return typeof name === 'string' ? [heldPartOf(owner.name, name)] : [];
  const leaves = (target as { leaves?: unknown }).leaves;
  return Array.isArray(leaves) ? leaves.flatMap((leaf) => heldPartsOfWhole(leaf, views)) : [];
}

// A page's element read with systems keeps its part: the sources' reading of the whole names neither.
function heldPartsOfWhole(leaf: unknown, views: readonly View[]): HeldTarget[] {
  const held = heldTargetsOf(leaf, views);
  const name = (leaf as { name?: unknown } | null)?.name;
  return held.length === 0 && typeof name === 'string' && name.startsWith(SCREEN_PREFIX) ? [{ system: name }] : held;
}

function heldOperationTarget({ name, systemKey }: { readonly name: string; readonly systemKey: string }): HeldTarget {
  return { system: systemKey, operation: name.slice(systemKey.length + 1) };
}

function heldPartOf(system: string, name: string): HeldTarget {
  if (name.startsWith(TOPIC_PREFIX)) return { system };
  if (name.startsWith(`${system}:`)) return { system, subject: name.slice(system.length + 1) };
  return name.startsWith(`${system}.`) ? { system, slice: name.slice(system.length + 1) } : { system };
}

const TOPIC_PREFIX = 'bus:';
const SCREEN_PREFIX = 'dom:';

// The report and the run it reads back name a bus by what it carries, the events.
function reportFamilyOf(family: string | undefined): string | undefined {
  return family === 'bus' ? 'event' : family;
}

function heldViewOf(view: View): HeldView {
  const system = view.name;
  const family = reportFamilyOf(textOf(ownDataOf(view, 'family')));
  const backend = backendOf(view);
  const slices = family === 'database' ? slicesOf(ownDataOf(view, 'tables') ?? ownDataOf(view, 'collections')) : {};
  const topics = family === 'event' ? namesIn(ownDataOf(view, 'topics')).map(([, name]) => name.slice(TOPIC_PREFIX.length)) : [];
  const messages = family === 'push' ? Object.fromEntries(namesIn(ownDataOf(view, 'messages')).map(([key, name]) => [key, name.slice(system.length + 1)])) : {};
  const operations = operationsOf(view);
  return {
    system,
    ...(family === undefined ? {} : { family }),
    // The backend the library answers for a view without one is its own name, no part of its key.
    ...(backend !== undefined && system.startsWith(`${backend}:`) ? { backend } : {}),
    ...(Object.keys(slices).length === 0 ? {} : { slices }),
    ...(topics.length === 0 ? {} : { topics }),
    ...(Object.keys(messages).length === 0 ? {} : { messages }),
    ...(Object.keys(operations).length === 0 ? {} : { operations }),
  };
}

// Accessors are never called: a view may build something in one.
function ownDataOf(value: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(value, key)?.value as unknown;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function entriesOf(group: unknown): [string, object][] {
  if (typeof group !== 'object' || group === null) return [];
  return Object.keys(group).flatMap((key): [string, object][] => {
    const part = ownDataOf(group, key);
    return typeof part === 'object' && part !== null ? [[key, part]] : [];
  });
}

function namesIn(group: unknown): [string, string][] {
  return entriesOf(group).flatMap(([key, part]): [string, string][] => {
    const name = textOf((part as { name?: unknown }).name);
    return name === undefined ? [] : [[key, name]];
  });
}

function slicesOf(group: unknown): Record<string, string> {
  const tables = entriesOf(group).map(([key, part]) => [key, (part as { storedTable?: { table: string; sliced: boolean } }).storedTable] as const);
  return Object.fromEntries(
    tables.flatMap(([key, stored]) => {
      if (stored?.sliced !== true) return [];
      const whole = tables.find(([, other]) => other?.table === stored.table && !other.sliced)?.[0];
      return whole === undefined ? [] : [[key, whole]];
    }),
  );
}

function operationsOf(view: View): Record<string, HeldOperation> {
  return Object.fromEntries(
    dataValuesOf(view).filter(isApiOperation).flatMap((value) => {
      const { name, systemKey, description } = value as { name: string; systemKey: string; description: string };
      if (systemKey !== view.name) return [];
      const route = routeOf(value);
      const operation: HeldOperation = {
        description,
        kind: value instanceof Query ? 'query' : 'command',
        ...(route?.method === undefined || route.path === undefined ? {} : { route: { method: route.method, path: route.path } }),
      };
      return [[name.slice(systemKey.length + 1), operation]];
    }),
  );
}
