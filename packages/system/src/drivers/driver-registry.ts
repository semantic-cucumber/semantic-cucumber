import type { SqlDriver } from '../sql/sql.driver';
import type { DocumentDriver } from '../document/document.driver';
import type { MessageBusDriver, SettleClock, Settling } from '../bus/message-bus.driver';
import type { PushDriver } from '../push/push.driver';
import type { BrowserDriver } from '../browser/browser.driver';
import type { ReplayCapture } from '../browser/replay';
import type { ExternalApiDriver } from '../http/external-api.driver';
import type { CacheDriver } from '../cache/cache.driver';

/** The instance a view reads when it names none: the one declared without a name. */
export const DEFAULT_INSTANCE = 'default';

/** The instances of one family, by the name the infra gave them. */
export type Instances<D> = Readonly<Record<string, D>>;

/**
 * The cucumber package fills this registry (through `initSemantics`) and this package reads it: the only channel
 * between them, in the right direction. State families and the bus hold named instances: a service has its business
 * database and its audit database, and a view names its own, never its engine.
 */
export interface InjectedDrivers {
  readonly sql?: Instances<SqlDriver>;
  readonly document?: Instances<DocumentDriver>;
  readonly cache?: Instances<CacheDriver>;
  readonly bus?: Instances<MessageBusDriver>;
  readonly push?: PushDriver;
  readonly browser?: BrowserDriver;
  readonly http?: ExternalApiDriver;
}

let injected: InjectedDrivers = {};

/** Called by `initSemantics`. */
export function useDrivers(drivers: InjectedDrivers): void {
  injected = drivers;
}

/** For tests, which must not contaminate each other. */
export function forgetDrivers(): void {
  injected = {};
}

/** Called by the library in a `BeforeAll`, so the corpus writes no loading hook. */
export async function bootstrapDrivers(): Promise<void> {
  await injected.http?.loadBaseline();
}

/** Called by the library once every system is open, before the first scenario. */
export async function startRecordingCalls(): Promise<void> {
  await injected.http?.startRecordingCalls?.();
}

/** Called by the library between scenarios, so the corpus writes no `Before` hook for it. */
export async function resetDrivers(): Promise<void> {
  await injected.browser?.resetState();
  for (const driver of Object.values(injected.bus ?? {})) driver.forgetPublished();
}

export interface UnsettledBuses {
  readonly late: readonly string[];
  readonly unverified: readonly string[];
}

/** Waits for every bus to have delivered what is on its way, `boundMs` at most each; names those late at their bound, and those that could not tell. */
export async function settleBuses(boundMs: number, clock?: SettleClock): Promise<UnsettledBuses> {
  const settlings = await Promise.all(Object.entries(injected.bus ?? {}).map(async ([name, driver]) => ({ name, settling: await driver.settle(boundMs, clock) })));
  const namesOf = (sought: Settling) => settlings.filter(({ settling }) => settling === sought).map(({ name }) => name);
  return { late: namesOf('late'), unverified: namesOf('unverified') };
}

/** Every SQL database the infra declares, by instance name: none is an error here, a suite may have no base. */
export function sqlDrivers(): Instances<SqlDriver> {
  return injected.sql ?? {};
}

/** The SQL database a view reads rows from — `Systems.SqlDatabase`. */
export function sqlDriver(instance: string = DEFAULT_INSTANCE, view?: string): SqlDriver {
  return instanceOf('sql', instance, view);
}

/** The document database a view reads documents from — `Systems.DocumentDatabase`. */
export function documentDriver(instance: string = DEFAULT_INSTANCE, view?: string): DocumentDriver {
  return instanceOf('document', instance, view);
}

/** The cache a view reads keys from — `Systems.Cache`. */
export function cacheDriver(instance: string = DEFAULT_INSTANCE, view?: string): CacheDriver {
  const driver = injected.cache?.[instance];
  if (driver !== undefined) return driver;
  throw new Error(
    `No cache ${describedInstance(instance)} in the infra${neededBy(view)}. ` +
      `Declare it in the infra given to initSemantics({ infra }): back().withCache(${declaredName(instance)}{ url: 'redis://…' }).`,
  );
}

type DatabaseFamily = 'sql' | 'document';

const MODELS: Readonly<Record<DatabaseFamily, { readonly holds: string; readonly view: string }>> = {
  sql: { holds: 'rows', view: 'Systems.SqlDatabase' },
  document: { holds: 'documents', view: 'Systems.DocumentDatabase' },
};

/**
 * A database instance of the expected model — or a sentence that says what is wrong: an
 * instance of the other model (the view and the URL disagree), or no instance at all.
 */
function instanceOf<F extends DatabaseFamily>(family: F, instance: string, view: string | undefined): NonNullable<InjectedDrivers[F]>[string] {
  const driver = injected[family]?.[instance];
  if (driver !== undefined) return driver as NonNullable<InjectedDrivers[F]>[string];

  const other: DatabaseFamily = family === 'sql' ? 'document' : 'sql';
  if (injected[other]?.[instance] !== undefined) {
    throw new Error(
      `The database ${describedInstance(instance)} holds ${MODELS[other].holds}, but ${viewNamed(view)} ` +
        `reads ${MODELS[family].holds}. Declare the view with ${MODELS[other].view}, or point it at a database of ${MODELS[family].holds}.`,
    );
  }
  throw new Error(
    `No database ${describedInstance(instance)} in the infra${neededBy(view)}. ` +
      `Declare it in the infra given to initSemantics({ infra }): back().withDatabase(${declaredName(instance)}{ url }).`,
  );
}

function describedInstance(instance: string): string {
  return instance === DEFAULT_INSTANCE ? '(the default one)' : `"${instance}"`;
}

function declaredName(instance: string): string {
  return instance === DEFAULT_INSTANCE ? '' : `'${instance}', `;
}

function neededBy(view: string | undefined): string {
  return view === undefined ? '' : `, needed by the view "${view}"`;
}

function viewNamed(view: string | undefined): string {
  return view === undefined ? 'the view' : `the view "${view}"`;
}

/** The bus a view reads messages from — `Systems.MessageBus`. */
export function busDriver(instance: string = DEFAULT_INSTANCE, view?: string): MessageBusDriver {
  const driver = injected.bus?.[instance];
  if (driver !== undefined) return driver;
  throw new Error(
    `No bus ${describedInstance(instance)} in the infra${neededBy(view)}. ` +
      `Declare it in the infra given to initSemantics({ infra }): back().withBus(${declaredName(instance)}{ url: 'kafka://…' or 'amqp://…' }).`,
  );
}

/** The bus drivers injected, by instance; none without a bus. */
export function busDrivers(): Instances<MessageBusDriver> {
  return injected.bus ?? {};
}

/**
 * Opens the subscription of every bus, once the views have declared their topics — the library
 * calls it before the first scenario, right after the views' `watch`.
 */
export async function openBuses(): Promise<void> {
  for (const driver of Object.values(injected.bus ?? {})) await driver.open();
}

/**
 * Closes every connection at the end of the run: one left open outlives the stack the run tears
 * down, and fails or retries in the background while the report is served. The push client and
 * the browser too: an open one keeps the process alive once the suite is over.
 */
export async function closeDrivers(): Promise<void> {
  const connections = [injected.bus, injected.cache, injected.sql, injected.document].flatMap((family) => Object.values(family ?? {}));
  const single = [injected.push, injected.browser].filter((driver) => driver !== undefined);
  const instances = [...connections, ...single];
  await Promise.allSettled(instances.map((driver) => driver.close()));
}

/** The push driver injected: what a `Systems.PushChannel` view needs. */
export function pushDriver(): PushDriver {
  return required(injected.push, 'push', 'a push channel (observe what the service or the page pushes)', "back().withPush(transport, { url }) or front().withPush('websocket', { url, messageFactories })");
}

/** What the pages need. */
export function browserDriver(): BrowserDriver {
  return required(injected.browser, 'browser', 'a browser (the pages observe the DOM)', 'front({ client }) or front({ baseUrl })');
}

/** Its absence is no error: a back-end corpus authenticates per request, without a browser. */
export function optionalBrowserDriver(): BrowserDriver | undefined {
  return injected.browser;
}

/**
 * The replay capture of the injected browser, or undefined — unlike `browserDriver()`, its
 * absence is not an error: a back-end corpus, or a front one that did not opt in, captures nothing.
 */
export function replayCapture(): ReplayCapture | undefined {
  return injected.browser?.replay();
}

/** The HTTP driver if the infra declares one: a suite may stub no external API. */
export function optionalHttpDriver(): ExternalApiDriver | undefined {
  return injected.http;
}

/** WireMock or a browser driver: what an `ExternalApi` needs. */
export function httpDriver(): ExternalApiDriver {
  return required(
    injected.http,
    'http',
    'an ExternalApi operation (simulate a dependency)',
    'back().withExternalApis({ mockUrl }) or front().withExternalApis(\'interception\' | { mockUrl })',
  );
}

/** A clear sentence naming the family, who needs it and the gesture, rather than an `undefined is not a function`. */
function required<T>(driver: T | undefined, family: string, who: string, gesture: string): T {
  if (driver === undefined) {
    throw new Error(
      `No "${family}" driver injected: ${who} needs it. ` +
        `Declare the ${family} driver in the infra given to initSemantics({ infra }): ${gesture}.`,
    );
  }
  return driver;
}
