import { Operation, Query, routeOf, type ApiRoute, type RecordedRequest, type RegisteredView } from '@semantic-cucumber/system';
import { backendOf, isOperationSystem, mountAddressOf } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from '../observation/observation';
import type { DeclaredRoute } from '../../vocabulary/route-overlaps';

/**
 * The name comes from the map key, so a view without one still declares. `reset` is written by the project, never
 * guessed, and optional: a system declared without it stays known (and counted among the unobserved), it is just not
 * reset.
 */
export interface DeclaredSystem {
  reset?(): void | Promise<void>;
}

/**
 * A system to open before the scenarios (a message bus, a push connection), recognized by its `watch` capability, never
 * by its class: `instanceof` fails across a package boundary that may hold two copies of one base class.
 */
interface ApiOperation {
  readonly systemKey: string;
  readonly part: string;
  readonly route: ApiRoute;
  readonly reads: boolean;
  readonly distinguishedByBody: boolean;
  readonly carries?: (request: RecordedRequest) => boolean;
}

function apiOperationsOf(system: DeclaredSystem): ApiOperation[] {
  return dataValuesOf(system).flatMap((value) => {
    const route = routeOf(value);
    const { name, systemKey } = value as { name?: string; systemKey?: string };
    if (route === undefined || name === undefined || systemKey === undefined) return [];
    const operation = value as Query | Operation;
    return [
      {
        systemKey,
        part: name.startsWith(`${systemKey}:`) ? name.slice(systemKey.length + 1) : name,
        route,
        reads: value instanceof Query,
        distinguishedByBody: operation.distinguishedByBody,
        ...(operation.distinguishedByBody ? { carries: (request: RecordedRequest) => operation.carriesItsBody(request) } : {}),
      },
    ];
  });
}

interface Watchable {
  readonly family: string;
  watch(): Promise<void>;
}

/**
 * Without this registry `reset()` could not be wired: the library only sees a system a phrase names, and the ones that
 * leak between scenarios are precisely those only `Given`s fill or that only hold mocks. Resetting just the seen ones
 * would miss those silently.
 */
export class SystemRegistry {
  private readonly declared = new Map<string, DeclaredSystem>();
  private readonly keptBetweenScenarios = new Set<DeclaredSystem>();
  private readonly unwatched = new Set<DeclaredSystem>();

  define(name: string, system: DeclaredSystem, settings: Partial<Pick<RegisteredView, 'resetEachScenario' | 'watchUnassertedWrites'>> = {}): void {
    this.declared.set(name, system);
    if (settings.resetEachScenario === false) this.keptBetweenScenarios.add(system);
    if (settings.watchUnassertedWrites === false) this.unwatched.add(system);
  }

  /**
   * The views the library built, read when the run starts: by then every module of the suite is loaded,
   * whatever imports it. Two views of one name would report as one, so the run refuses them.
   */
  adopt(views: readonly RegisteredView[]): void {
    for (const { view, resetEachScenario, watchUnassertedWrites } of views) {
      const name = (view as { name: string }).name;
      if (this.declared.has(name)) throw twoViewsNamed(name);
      this.define(name, view as DeclaredSystem, { resetEachScenario, watchUnassertedWrites });
    }
  }

  names(): string[] {
    return [...this.declared.keys()];
  }

  /**
   * Whether an observable belongs to a declared system: the system itself, or what its data properties hold,
   * a view's topics, an API's operations, a push view's subjects. Accessors are never called: a
   * view may build something in one.
   */
  holds(observable: unknown): boolean {
    return [...this.declared.values()].some((system) => reaches(system, observable, HOLDING_DEPTH));
  }

  /**
   * The names a phrase may give a declared system. The map key (`orderDb`) is not one: a phrase names the system
   * (`db:orders`) or one of its observables, so comparing the key to measured names would accuse everyone.
   */
  knownAs(): Map<string, string[]> {
    const names = new Map<string, string[]>();

    for (const [key, system] of this.declared) {
      // Their commands left unasserted are told scenario by scenario; a query is never an effect.
      if (isOperationSystem(system)) continue;
      const candidates: string[] = [];
      const ownName = (system as { name?: unknown }).name;
      if (typeof ownName === 'string') candidates.push(ownName);

      for (const [, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(system))) {
        if (descriptor.get !== undefined) continue;
        for (const observable of observablesIn(descriptor.value)) candidates.push(observable);
      }

      names.set(key, candidates);
    }

    return names;
  }

  /**
   * Watched even when no phrase names them: a journal is measured by a counter, so observing it is free, and it is the
   * only way to tell a topic or socket moves unwatched. Accessors are never called: a view may build something in one.
   */
  journals(): AnyObservable[] {
    const found = new Set<AnyObservable>();

    for (const system of this.declared.values()) {
      if (isJournal(system)) found.add(system);

      // A view declared in one object groups its journals: a bus's `topics`, a push channel's `messages`.
      for (const value of dataValuesOf(system)) {
        if (isJournal(value)) found.add(value);
        else for (const part of dataValuesOf(value)) if (isJournal(part)) found.add(part);
      }
    }

    return [...found];
  }

  /** The journals of the topics the declared buses carry, one level down in their views (`view.topics.orders`), 126. */
  topicJournals(): AnyObservable[] {
    const found = new Set<AnyObservable>();
    for (const system of this.declared.values()) {
      for (const value of dataValuesOf(system)) {
        for (const part of [value, ...dataValuesOf(value)]) {
          if (isJournal(part) && (part as { semanticFamily?: string }).semanticFamily === 'message') found.add(part);
        }
      }
    }
    return [...found];
  }

  /**
   * The states the declared systems carry: their tables, key slices and collections.
   *
   * Watched by default for unasserted writes: a fingerprint costs a fraction of a
   * millisecond on a test base, and a promise kept only by those who know an option is no promise.
   * A view keeps its states one level down (`view.tables.orders`), hence the second level. Getters
   * are never called: a state resolves its driver on first use, never at declaration.
   */
  states(): AnyObservable[] {
    const found = new Set<AnyObservable>();

    for (const system of this.declared.values()) {
      if (this.unwatched.has(system)) continue;
      for (const value of dataValuesOf(system)) {
        if (isState(value)) found.add(value);
        else for (const part of dataValuesOf(value)) if (isState(part)) found.add(part);
      }
    }

    return [...found];
  }

  /** What the browser keeps, one value under each name: no rows to diff, only a fingerprint for the writes no phrase checked. */
  presentStates(): AnyObservable[] {
    const found = new Set<AnyObservable>();

    for (const system of this.declared.values()) {
      if (this.unwatched.has(system)) continue;
      for (const value of dataValuesOf(system)) {
        if (isWatchedPresent(value)) found.add(value);
        else for (const part of dataValuesOf(value)) if (isWatchedPresent(part)) found.add(part);
      }
    }

    return [...found];
  }

  /** Each operation the declared external APIs carry, under its system's identity and its own name. */
  apiOperations(): ApiOperation[] {
    return this.operationSystems().flatMap(apiOperationsOf);
  }

  /** Each operation of the declared external APIs with its route, under the backend that holds its URL. */
  declaredRoutes(): DeclaredRoute[] {
    return this.operationSystems().flatMap((system) => {
      const backend = backendOf(system);
      if (backend === undefined) return [];
      return apiOperationsOf(system).map(({ systemKey, part, route, reads, distinguishedByBody, carries }) => ({
        system: systemKey,
        reads,
        backend,
        operation: part,
        method: route.method,
        path: route.path,
        distinguishedByBody,
        ...(carries === undefined ? {} : { carries }),
        address: mountAddressOf(backend),
      }));
    });
  }

  /** The backend of each declared external API, with or without operations: what a mount point may name. */
  declaredBackends(): string[] {
    return this.operationSystems().flatMap((system) => backendOf(system) ?? []);
  }

  private operationSystems(): DeclaredSystem[] {
    return [...this.declared.values()].filter((system) => isOperationSystem(system));
  }

  /** The routes of the operations the declared external APIs carry: a call on none of them is undeclared. */
  apiRoutes(): ApiRoute[] {
    return [...this.declared.values()]
      .filter((system) => isOperationSystem(system))
      .flatMap((system) => dataValuesOf(system).map(routeOf))
      .filter((route): route is ApiRoute => route !== undefined);
  }

  /**
   * Called before a scenario, never after: `closeGroup` queries the observables again, so a reset after would make its
   * findings false, not empty.
   *
   * The views follow the order of their imports, not of their foreign keys: a reset that fails is tried
   * again after the others, pass after pass while one succeeds, then its first error is the run's.
   */
  async resetAll(): Promise<void> {
    let pending = [...this.declared].filter(([, system]) => !this.keptBetweenScenarios.has(system));
    const firstErrors = new Map<string, unknown>();
    while (pending.length > 0) {
      const failed: typeof pending = [];
      for (const entry of pending) {
        try {
          await entry[1].reset?.();
        } catch (error) {
          if (!firstErrors.has(entry[0])) firstErrors.set(entry[0], error);
          failed.push(entry);
        }
      }
      if (failed.length === pending.length) throw resetFailed(failed[0]![0], firstErrors.get(failed[0]![0]));
      pending = failed;
    }
  }

  /**
   * A bus once before the first scenario, a subscription taken per scenario losing the messages in between; a push
   * connection before each scenario's first step, as it lasts a scenario.
   */
  async watchAll(ofFamily: (family: string) => boolean = () => true): Promise<void> {
    for (const system of this.declared.values()) {
      if (isWatchable(system) && ofFamily(system.family)) await system.watch();
    }
  }

  /** Once the scenario's measures are read: a connection that lasts a scenario closes, and the next opens its own. */
  async endScenarioAll(ofFamily: (family: string) => boolean): Promise<void> {
    for (const system of this.declared.values()) {
      if (isWatchable(system) && ofFamily(system.family) && hasScenarioEnd(system)) await system.endScenario();
    }
  }

  /** Why the scenario's connection of a family was refused: the scenario goes on, and the end of the run says it. */
  refusalOf(ofFamily: (family: string) => boolean): string | undefined {
    for (const system of this.declared.values()) {
      if (isWatchable(system) && ofFamily(system.family) && hasRefusal(system)) {
        const refusal = system.refusal();
        if (refusal !== undefined) return refusal;
      }
    }
    return undefined;
  }

  /** @internal */
  clear(): void {
    this.declared.clear();
    this.keptBetweenScenarios.clear();
    this.unwatched.clear();
  }
}

function twoViewsNamed(name: string): Error {
  return new Error(`Two views are named "${name}": the report would show them as one. Build each view once, under a name of its own.`);
}

function resetFailed(name: string, cause: unknown): Error {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new Error(`The view "${name}" could not be reset before the scenario, even after the other views were: ${reason}`, { cause });
}

function hasScenarioEnd(value: object): value is { endScenario(): Promise<void> } {
  return typeof (value as { endScenario?: unknown }).endScenario === 'function';
}

function hasRefusal(value: object): value is { refusal(): string | undefined } {
  return typeof (value as { refusal?: unknown }).refusal === 'function';
}

function isWatchable(value: unknown): value is Watchable {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<Watchable>;
  return typeof candidate.family === 'string' && typeof candidate.watch === 'function';
}

// One level is enough (a table holds its facets, a view its tables); deeper would walk the project's data.
function observablesIn(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];

  const ownName = (value as { name?: unknown }).name;
  const own = typeof ownName === 'string' ? [ownName] : [];
  const parts = Object.values(value).flatMap((part) => {
    const name = (part as { name?: unknown } | null)?.name;
    return typeof name === 'string' ? [name] : [];
  });

  return [...own, ...parts];
}

/** The values an object holds in its own data properties — accessors left uncalled. */
function dataValuesOf(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(Object.getOwnPropertyDescriptors(value))
    .filter((descriptor) => descriptor.get === undefined)
    .map((descriptor) => descriptor.value as unknown);
}

/** A declared state (a table, a key slice, a collection) — its whole, which carries its facets as leaves. */
function isState(value: unknown): value is AnyObservable {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<AnyObservable> & { readonly leaves?: unknown };
  return (
    candidate.form === 'state' &&
    typeof candidate.name === 'string' &&
    typeof candidate.mark === 'function' &&
    typeof candidate.since === 'function' &&
    Array.isArray(candidate.leaves)
  );
}

function isWatchedPresent(value: unknown): value is AnyObservable {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<AnyObservable> & { readonly keptByTheBrowser?: unknown; readonly fingerprint?: unknown };
  return candidate.form === 'state' && candidate.keptByTheBrowser === true && typeof candidate.fingerprint === 'function';
}

function isJournal(value: unknown): value is AnyObservable {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<AnyObservable>;
  return (
    candidate.form === 'journal' &&
    typeof candidate.name === 'string' &&
    typeof candidate.mark === 'function' &&
    typeof candidate.since === 'function'
  );
}

// A view's table facet (`view.tables.orders.created`) is the deepest a phrase names.
const HOLDING_DEPTH = 4;

function reaches(value: unknown, wanted: unknown, depth: number): boolean {
  if (value === wanted) return true;
  if (depth === 0 || typeof value !== 'object' || value === null) return false;
  const held = Array.isArray(value)
    ? value
    : Object.values(Object.getOwnPropertyDescriptors(value))
        .filter((descriptor) => descriptor.get === undefined)
        .map((descriptor) => descriptor.value as unknown);
  return held.some((child) => reaches(child, wanted, depth - 1));
}
