import type { Observable } from '../core/system';

/**
 * A query a `Given` mocks is an input of the use case: the `When` window reads this registry to measure what
 * the application actually consumed. Scenario-scoped, a thin bridge the cucumber package reads so that no instance
 * crosses the package boundary at runtime.
 */
const stubbed = new Set<Observable<unknown, unknown>>();
const stubbedCommandsSet = new Set<Observable<unknown, unknown>>();
const stubMarks = new Map<Observable<unknown, unknown>, Promise<unknown>>();

// Marked as its first stub is set up, not at the next step: a Given that sets up a stub and then makes the call
// it answers would otherwise call it before the mark, and the stub be named never called.
function markOnce(operation: Observable<unknown, unknown>): Promise<void> {
  const known = stubMarks.get(operation);
  if (known !== undefined) return known.then(() => undefined);
  const mark = operation.mark();
  stubMarks.set(operation, mark);
  // A read of the journal that failed is not kept: the next stub of the operation marks it again.
  mark.catch(() => {
    if (stubMarks.get(operation) === mark) stubMarks.delete(operation);
  });
  return mark.then(() => undefined);
}

/** Where the journal of the operation stood when the scenario first stubbed it. */
export async function stubMarkOf<Mark>(operation: Observable<Mark, unknown>): Promise<Mark | undefined> {
  return (await stubMarks.get(operation as Observable<unknown, unknown>)) as Mark | undefined;
}

export function noteStubbedQuery(query: Observable<unknown, unknown>): Promise<void> {
  stubbed.add(query);
  return markOnce(query);
}

export function stubbedQueries(): readonly Observable<unknown, unknown>[] {
  return [...stubbed];
}

/**
 * Signals a command just stubbed. Not an input — the application sends it, it does not
 * read it — but a stub the act may never call, which the scenario would then believe in for nothing.
 */
export function noteStubbedCommand(command: Observable<unknown, unknown>): Promise<void> {
  stubbedCommandsSet.add(command);
  return markOnce(command);
}

/** The commands stubbed this scenario, watched only to tell one the act never called. */
export function stubbedCommands(): readonly Observable<unknown, unknown>[] {
  return [...stubbedCommandsSet];
}

interface AwaitedWrite {
  readonly read: string;
  readonly write: Observable<unknown, unknown>;
}

const awaitedWrites: AwaitedWrite[] = [];

/** Signals a read answering otherwise once a write is accepted (`after`): that write must be one the scenario stubs. */
export function noteAwaitedWrite(read: string, write: Observable<unknown, unknown>): void {
  awaitedWrites.push({ read, write });
}

/**
 * Called at the act: a write no stub of the scenario serves is never seen accepted, so the answer after it would wait
 * for nothing, and the scenario fail on a read that looks right.
 */
export function assertAwaitedWritesStubbed(): void {
  const stubbedWrites = new Set([...stubbedCommandsSet, ...outages.map((outage) => outage.operation)]);
  const missing = awaitedWrites.filter((awaited) => !stubbedWrites.has(awaited.write));
  if (missing.length === 0) return;
  throw new Error(
    missing.map(({ read, write }) => `${read} waits for ${write.name}, which no stub of the scenario serves: stub it in a Given (succeedsWith, failsWith).`).join('\n'),
  );
}

/** Called before each scenario. */
export function forgetStubbedQueries(): void {
  stubbed.clear();
  stubbedCommandsSet.clear();
  stubMarks.clear();
  outages.length = 0;
  awaitedWrites.length = 0;
}

export interface OutageStub {
  readonly operation: Observable<unknown, unknown>;
  readonly system: string;
  readonly kind: 'query' | 'command';
  readonly whole: boolean;
  /** Whether a recorded call was served by this outage, by the mock server's rule: absent, any call of the route was. */
  readonly serves?: (request: unknown) => boolean;
  /** What chose its requests, its params or its body: two outages of one operation for two choices are two outages. */
  readonly selection?: string;
}

const outages: OutageStub[] = [];

/**
 * Signals an operation put down, alone or with its whole system (d27). Kept apart from the stubs the act must call: a
 * failure the act never meets is a test that proves nothing, not a stub to remove, and the run must tell which it met.
 */
export function noteOutageStub(outage: OutageStub): Promise<void> {
  keepOutage(outage);
  return markOnce(outage.operation);
}

function keepOutage(outage: OutageStub): void {
  const ofTheOperation = outages.filter((noted) => noted.operation === outage.operation);
  if (outage.whole) {
    for (const noted of ofTheOperation) outages.splice(outages.indexOf(noted), 1);
    outages.push(outage);
    return;
  }
  if (ofTheOperation.some((noted) => noted.whole || noted.selection === outage.selection)) return;
  outages.push(outage);
}

export function outageStubs(): readonly OutageStub[] {
  return [...outages];
}
