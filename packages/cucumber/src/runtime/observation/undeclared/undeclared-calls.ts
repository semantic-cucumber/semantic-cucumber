import { type ApiRoute, type JournalMark, type RecordedRequest } from '@semantic-cucumber/system';
import { isCallOn } from '@semantic-cucumber/system/internal';
import type { UndeclaredWatch } from './undeclared-watch';
import type { SpanWatcher } from '../../front/browser-spans';
import { seemsToAuthenticate } from '../../front/authentication-routes';
import type { UndeclaredCall, OperationCalls, UnmockedQuery, UnverifiedCalls } from '../../../model/facts/run/observed-run';
import { callsByOperation, declaredOperationOf } from './calls-by-operation';

/** A declared route, where its backend is mocked: empty, or absent, at the root of the shared mock server. */
export type MockedRoute = ApiRoute & {
  readonly backend?: string;
  readonly address?: string;
  readonly system?: string;
  readonly operation?: string;
  readonly reads?: boolean;
  /** Present when the operation shares its route with others: whether a call carries the body it names. */
  readonly carries?: (call: RecordedRequest) => boolean;
};

interface CallJournal {
  mark(): Promise<JournalMark>;
  since(mark: JournalMark): Promise<RecordedRequest[]>;
}

export class UndeclaredCalls implements UndeclaredWatch<UndeclaredCall>, SpanWatcher {
  private mark?: JournalMark;
  private calls: readonly RecordedRequest[] = [];
  private read = false;
  private readonly opening: CallSpan;

  constructor(
    private readonly journal: CallJournal,
    private readonly declaredRoutes: () => readonly MockedRoute[],
  ) {
    this.opening = new CallSpan(journal, () => this.mark !== undefined);
  }

  async baseline(): Promise<void> {
    this.calls = [];
    this.read = false;
    this.opening.forget();
    this.mark = await this.journal.mark();
  }

  async snapshot(): Promise<void> {
    if (this.mark === undefined) return;
    // A journal cleared during the act would give a wrong delta: nothing is said rather than something false.
    const calls = await this.journal.since(this.mark).catch(() => undefined);
    this.calls = calls ?? [];
    this.read = calls !== undefined;
  }

  spanStarts(): Promise<void> {
    return this.opening.spanStarts();
  }

  spanEnds(): Promise<void> {
    return this.opening.spanEnds();
  }

  moved(): readonly UndeclaredCall[] {
    return undeclaredOf(this.calls, this.declaredRoutes());
  }

  unverified(): UnverifiedCalls {
    const loading = this.opening.counted();
    const sorted = { authentication: [] as RecordedRequest[], duringLoading: [] as RecordedRequest[], afterOpening: [] as RecordedRequest[] };
    for (const call of this.calls) {
      const duringLoading = takenFrom(loading, call);
      if (seemsToAuthenticate(new URL(call.url, 'http://mock').pathname)) sorted.authentication.push(call);
      else (duringLoading ? sorted.duringLoading : sorted.afterOpening).push(call);
    }
    const routes = this.declaredRoutes();
    return {
      authentication: undeclaredOf(sorted.authentication, routes),
      duringLoading: undeclaredOf(sorted.duringLoading, routes),
      afterOpening: undeclaredOf(sorted.afterOpening, routes),
    };
  }

  /** `undefined` when the journal could not be read: no count rather than a false zero. */
  declaredCalls(): readonly OperationCalls[] | undefined {
    if (!this.read) return undefined;
    const routes = this.declaredRoutes();
    const byOperation = new Map<string, number>();
    for (const call of this.calls) {
      const operation = declaredOperationOf(routes, call);
      if (operation === undefined) continue;
      byOperation.set(operation, (byOperation.get(operation) ?? 0) + 1);
    }
    return [...byOperation.entries()].map(([operation, count]) => ({ operation, count }));
  }

  /** `undefined` when the journal could not be read. */
  actCalls(): readonly RecordedRequest[] | undefined {
    return this.read ? this.calls : undefined;
  }

  // A journal that does not say whether a mock answered tells nothing: a front mocked in the browser has none to ask.
  // A command no mock answered is left to the outputs, which already show it.
  unmockedQueries(): readonly UnmockedQuery[] {
    const routes = this.declaredRoutes();
    const queries = new Set(routes.filter((route) => route.reads === true).map((route) => `${route.system}:${route.operation}`));
    const unanswered = callsByOperation(this.calls.filter((call) => call.matched === false), routes);
    return unanswered.flatMap((call) => (call.operation !== undefined && queries.has(call.operation) ? [{ ...call, operation: call.operation }] : []));
  }
}

function undeclaredOf(calls: readonly RecordedRequest[], routes: readonly MockedRoute[]): readonly UndeclaredCall[] {
  const byRoute = new Map<string, { method: string; path: string; count: number; expectedAt?: UndeclaredCall['expectedAt'] }>();
  for (const call of calls) {
    const address = call.mountedAt ?? '';
    if (routes.some((route) => (route.address ?? '') === address && isCallOn(route, call) && route.carries?.(call) !== false)) continue;
    const elsewhere = routes.filter((route) => (route.address ?? '') !== address && isCallOn(route, call));
    const method = call.method.toUpperCase();
    const path = new URL(call.url, 'http://mock').pathname;
    const known = byRoute.get(`${method} ${path}`);
    if (known !== undefined) known.count += 1;
    else
      byRoute.set(`${method} ${path}`, {
        method,
        path,
        count: 1,
        ...(elsewhere.length === 0 ? {} : { expectedAt: uniqueBackends(elsewhere) }),
      });
  }
  return [...byRoute.values()];
}

/**
 * The calls the journal received during a span. A span's calls are read again from the journal: the same call twice
 * is told apart by count, never by identity.
 */
class CallSpan implements SpanWatcher {
  private mark?: JournalMark;
  private calls: RecordedRequest[] = [];

  constructor(
    private readonly journal: CallJournal,
    private readonly watching: () => boolean,
  ) {}

  async spanStarts(): Promise<void> {
    this.mark = this.watching() ? await this.journal.mark() : undefined;
  }

  async spanEnds(): Promise<void> {
    if (this.mark === undefined) return;
    this.calls.push(...(await this.journal.since(this.mark).catch(() => [])));
    this.mark = undefined;
  }

  forget(): void {
    this.calls = [];
    this.mark = undefined;
  }

  counted(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const call of this.calls) counts.set(signatureOf(call), (counts.get(signatureOf(call)) ?? 0) + 1);
    return counts;
  }
}

function takenFrom(counts: Map<string, number>, call: RecordedRequest): boolean {
  const left = counts.get(signatureOf(call)) ?? 0;
  if (left > 0) counts.set(signatureOf(call), left - 1);
  return left > 0;
}

function signatureOf(call: RecordedRequest): string {
  return `${call.mountedAt ?? ''} ${call.method} ${call.url} ${call.bodyText}`;
}

function uniqueBackends(routes: readonly MockedRoute[]): { backend: string; address: string }[] {
  const byBackend = new Map(routes.map((route) => [route.backend ?? '', { backend: route.backend ?? '', address: route.address ?? '' }]));
  return [...byBackend.values()];
}
