import type { ReplayCaptureShape, DomKeyframeShape, ReplayGestureShape, ReplayTargetShape, ReplayBoxShape, ReplayHighlightShape, ReplayInteractiveShape, ReplayOverlayShape, ReplayScreenFactsShape, OutcomeHighlightShape, ReplayAssetsShape } from './browser/replay';
import type { BrowserClientShape, BrowserConditionsShape, DomProjectionShape, DomApparitionShape, SessionStateShape, IndexedDbShapeShape, IndexedDbStoreShapeShape, ContentFilterShape } from './browser/browser-client';
import type { BrowserNetworkShape, InterceptedRequestShape, InterceptedResponseShape, WebSocketRouteHandleShape } from './browser/browser-api.driver';
import type { BusClientShape, BusMessageShape, BusTapShape, ObservedMessageShape, TapOptionsShape, TapDrainShape } from './bus/clients/message-bus-client';
import type { BusConfigShape } from './bus/bus-config';
import type { BusContractOptionsShape } from './contracts/bus.contract';
import type { CacheClientShape, ScanPageShape } from './cache/redis-client';
import type { CacheContractOptionsShape } from './contracts/cache.contract';
import type { ContractCaseShape } from './contracts/contract';
import type { DocumentClientShape } from './document/document-client';
import type { DocumentContractOptionsShape } from './contracts/document.contract';
import type { MessageToPageClientShape } from './drivers/front';
import type { FrameCodecShape } from './push/transports/frame-codec';
import type { HttpResponse, OutgoingHttpRequestShape } from './drivers/back';
import type { PushClientShape, PushedMessageShape } from './push/push-client';
import type { SqlClientShape } from './sql/clients/sql-client';
import type { SqlContractOptionsShape } from './contracts/sql.contract';
import type { SqlDialectShape, SqlCatalogShape, SqlFingerprintShape, CatalogQueryShape } from './sql/clients/sql-dialect';
import type { SqlEngineShape, DocumentEngineShape, CacheEngineShape, BusEngineShape } from './drivers/engines';
import { busEngineContract } from './contracts/bus.contract';
import { cacheEngineContract } from './contracts/cache.contract';
import { documentEngineContract } from './contracts/document.contract';
import { sqlEngineContract } from './contracts/sql.contract';
import { mysqlDialect, postgresDialect } from './sql/clients/sql-dialect';

/** The types of what a project writes to plug its own technology into the library. */
export namespace Adapters {
  /** Keeps an element by the text of an element it holds. */
  export interface ContentFilter extends ContentFilterShape {}

  /** What a browser client offers when replay capture is enabled. */
  export interface ReplayCapture extends ReplayCaptureShape {}

  /** One picture of the page in the report replay, before a gesture or after an assertion. */
  export interface DomKeyframe extends DomKeyframeShape {}

  /** The gesture a keyframe precedes, and the element it lands on. */
  export interface ReplayGesture extends ReplayGestureShape {}

  /** A primitive gesture the replay can animate. */
  export type ReplayVerb = 'click' | 'fill' | 'select' | 'check' | 'uncheck' | 'hover' | 'focus' | 'clear' | 'press' | 'dragTo' | 'navigate' | 'receive';

  /** Where the gesture landed, within the keyframe taken just before it (same instant, same DOM). */
  export interface ReplayTarget extends ReplayTargetShape {}

  /** Where an element stands on the screen, in CSS pixels. */
  export interface ReplayBox extends ReplayBoxShape {}

  /**
   * An element an assertion read. `matched`: the assertion retained this very row; otherwise the
   * element only belongs to the zone the step read — shown as such, never as the verified one.
   */
  export interface ReplayHighlight extends ReplayHighlightShape {}

  /**
   * An element the user can act on, as the page showed it. Listed in the page, where the browser knows
   * what is visible and what an element is called — a snapshot knows neither.
   */
  export interface ReplayInteractive extends ReplayInteractiveShape {}

  /** What an inventoried element opens over the page: a menu, a dialog. */
  export interface ReplayOverlay extends ReplayOverlayShape {}

  /** What a screen tells beside the actions it lists: said by the page, where a snapshot cannot be asked. */
  export interface ReplayScreenFacts extends ReplayScreenFactsShape {}

  /**
   * What an assertion read on screen: the DOM projection it consulted and, when the assertion says
   * so, the projected items that matched. Without items, every element the projection selects counts.
   */
  export interface OutcomeHighlight extends OutcomeHighlightShape {}

  /**
   * The resources the snapshots point to (fonts, images, stylesheets), collected during the run so
   * the report replays offline: a report opened after the app is stopped must never show a broken page.
   */
  export interface ReplayAssets extends ReplayAssetsShape {}

  /** Any engine: one of the four models a URL can name. */
  export type Engine = SqlEngine | DocumentEngine | CacheEngine | BusEngine;

  /** A SQL engine: a client that runs statements, and the dialect they are written in. */
  export interface SqlEngine extends SqlEngineShape {}

  /** A document engine: a client that finds, inserts and deletes nested documents. */
  export interface DocumentEngine extends DocumentEngineShape {}

  /** A cache engine: a client that scans and reads keys. */
  export interface CacheEngine extends CacheEngineShape {}

  /** A bus engine: a client that subscribes and publishes. It receives the whole bus configuration. */
  export interface BusEngine extends BusEngineShape {}

  // ai-review:start — the example names what a project can import
  /**
   * One check of an engine against the port of its model: a sentence, and what proves it.
   *
   * A contract is a list of cases, not a test file: the library depends on no test runner, so the
   * engine's author plays the cases in theirs —
   * `for (const check of Adapters.contracts.sql(…)) it(check.name, check.run)`.
   * The cases share the store and run in order; each one starts from what it cleans itself.
   */
  export interface ContractCase extends ContractCaseShape {}
  // ai-review:end

  /** What `Adapters.contracts.sql` plays on: the engine and a database it may write to. */
  export interface SqlContractOptions extends SqlContractOptionsShape {}

  /** What `Adapters.contracts.document` plays on: the engine, a database, and a write made as the service makes one. */
  export interface DocumentContractOptions extends DocumentContractOptionsShape {}

  /** What `Adapters.contracts.cache` plays on: the engine and a cache it may write to. */
  export interface CacheContractOptions extends CacheContractOptionsShape {}

  /** What `Adapters.contracts.bus` plays on: the engine and a bus it may publish on. */
  export interface BusContractOptions extends BusContractOptionsShape {}

  /** A port so the library never picks the project's driver, and `SqlDriver` is testable without docker. */
  export interface SqlClient extends SqlClientShape {}

  /**
   * What differs from one SQL engine to another, and nothing more: quoting, placeholders,
   * JSON paths, the catalog of columns, the content hash. The driver writes its statements
   * once against this, so a view never knows which engine runs below it.
   */
  export interface SqlDialect extends SqlDialectShape {}

  /** The engine's catalog, each query answering for a table named by its namespace (a base, a schema) and its name. */
  export interface SqlCatalog extends SqlCatalogShape {}

  /** How an engine hashes a table's rows without returning them. */
  export interface SqlFingerprint extends SqlFingerprintShape {}

  /** A query of the engine catalog, with its parameters. */
  export interface CatalogQuery extends CatalogQueryShape {}

  /**
   * The technical access to a document database, reduced to what an observation and a scenario
   * setup need. A port: Mongo fills it, and so can any store of nested documents — the driver
   * never sees the engine's own query language.
   *
   * A filter is a set of equalities; a dotted key follows a path into nested documents
   * (`{ 'shipment.order_id': 'O-1' }`).
   */
  export interface DocumentClient extends DocumentClientShape {}

  /** A document as the store holds it: nested objects and arrays included. */
  export type StoredDocument = Record<string, unknown>;

  /**
   * The Redis port: what an observation and a scenario setup need, nothing more.
   *
   * Narrow on purpose — it keeps the driver testable without a server, and lets a project plug
   * another client than node-redis behind it.
   */
  export interface CacheClient extends CacheClientShape {}

  /** One page of a `SCAN`: the cursor to resume from (`'0'` once done) and the keys found. */
  export interface ScanPage extends ScanPageShape {}

  /**
   * The technical access to a bus, reduced to what an observation needs.
   *
   * A port, because buses do not look alike: Kafka and RabbitMQ share neither configuration nor API.
   * The driver only depends on these three gestures, and an in-memory fake fills them in ten lines.
   */
  export interface BusClient extends BusClientShape {}

  /**
   * A message as it travels on a bus: bytes, untouched until a view reads them. A text conversion
   * here would corrupt what is not UTF-8 — a Confluent Avro value starts with a zero byte and a
   * schema id — and no decoder could read it back.
   */
  export interface BusMessage extends BusMessageShape {}

  /**
   * `pending`: a message has not reached the suite yet. `assigning`: a watched topic exists on the bus,
   * created during the run, and the subscription has not taken it in yet: what was published on it is
   * still to come, worth waiting for past the scenario's bound. `consuming`: the services have not
   * acknowledged what the suite published, which proves nothing past a bound (a consumer may commit on a
   * timer), or cannot be asked. `unknown`: the engine cannot tell what is on its way to the suite, and the caller waits a
   * grace delay.
   */
  export type BusBacklog = 'drained' | 'pending' | 'assigning' | 'consuming' | 'unknown';

  /**
   * Every topic of a broker, read by a consumer that takes nothing from the suite or the services: what `run --observe`
   * says a step sent.
   */
  export interface BusTap extends BusTapShape {}

  /** A message read by a tap: where it lies in its topic; partition 0 and the order of delivery on an engine without partitions. */
  export interface ObservedMessage extends ObservedMessageShape {}

  /** What a tap listens to on the bus, beside the watched topics. */
  export interface TapOptions extends TapOptionsShape {}

  /** What a drain read; `caughtUp` false when the bound passed first, and a message may sit on the next drain. */
  export interface TapDrain extends TapDrainShape {}

  /**
   * Where a bus is, and what its engine needs. Options of the other engine are ignored: the same
   * infra line serves a Kafka stack and a RabbitMQ one, the URL alone switching between them.
   */
  export interface BusConfig extends BusConfigShape {}

  /**
   * A port because socket.io, native WebSocket and SSE share neither API nor protocol: the project supplies rooms, auth,
   * URL and technology, and the library only ever sees "a connection yields messages by subject", never a project's
   * event or room.
   */
  export interface PushClient extends PushClientShape {}

  /**
   * A pushed message, as the project's client hands it over: split in two by the client itself.
   *
   * Neither field is on the wire. Each application pushes in its own format; its client knows it,
   * and answers two questions about every message it receives: what is it called, and what else
   * does it carry. With socket.io, the event name and its data; with a JSON frame, the frame's own
   * name field (`type`, `event`…) and the rest of the frame; with SSE, `event:` and `data:`; with a
   * channel that pushes a single kind unnamed, a constant the client picks.
   */
  export interface PushedMessage extends PushedMessageShape {}

  /**
   * How the frames of a channel translate to messages and back: the convention of the server, the same for every
   * frame of the connection. `read` receives the frame parsed from JSON, or its text when it is not JSON, and
   * returns `undefined` for a frame that is no message the views know; a string `write` returns is sent as is.
   */
  export interface FrameCodec extends FrameCodecShape {}

  /** A custom HTTP transport: the way out for authentication and headers. */
  export type SendRequest = (request: OutgoingHttpRequest) => Promise<HttpResponse>;

  export interface OutgoingHttpRequest extends OutgoingHttpRequestShape {}

  /**
   * The port to a driven browser: the real technology (Playwright, Puppeteer) lives in the corpus. The library sees
   * "a page renders appearances per subject", never a `.toast`; a screenshot is taken inside the client.
   */
  export interface BrowserClient extends BrowserClientShape {}

  /** The browser's network interception port, implemented by the corpus (Playwright `page.route`). */
  export interface BrowserNetwork extends BrowserNetworkShape {}

  /** What `front()` takes: a browser client that also intercepts the network. */
  export interface BrowserSurface extends BrowserClient, BrowserNetwork {}

  /**
   * For a front whose socket cannot be intercepted at the edge (`io(url)` towards a host that does not speak WebSocket):
   * its client subclass pushes into the page itself, declared by `.withPush('client', { messageFactories })`.
   */
  export interface MessageToPageClient extends MessageToPageClientShape {}

  /** What a `Given.BrowserIs` sets: the conditions the browser plays the scenario under, which the app reads but no test measures. */
  export interface BrowserConditions extends BrowserConditionsShape {}

  /** A language (`fr-FR`) and a time zone (`Europe/Paris`). */
  export interface Locale {
    readonly language?: string;
    readonly timezone?: string;
  }

  /**
   * The serialized callbacks run in the page, not in the test: the corpus keeps them pure and serializable, the library
   * never inspects them.
   */
  export interface DomProjection extends DomProjectionShape {}

  /** `items` is what is asserted, `capture` only what is shown: pixels are never judged. */
  export interface DomApparition extends DomApparitionShape {}

  /**
   * Data, not a function: the library knows neither `getByRole` nor a selector, the client resolves the
   * intention, as it already owns actionability. `css` is the explicit way out.
   */
  export type SerializedLocator = (
    | { readonly kind: 'css'; readonly value: string }
    | { readonly kind: 'testId'; readonly value: string }
    /** The accessible name is matched exactly unless `exact: false` asks for a substring. */
    | { readonly kind: 'role'; readonly role: string; readonly name?: string; readonly exact?: boolean }
    /** A part of the label is enough unless `exact: true` asks for the whole: a gesture fails when several elements match. */
    | { readonly kind: 'label'; readonly value: string; readonly exact?: boolean }
    | { readonly kind: 'text'; readonly value: string }
  ) & {
    /** Searched inside this other element only — a dialog's own button, a tab of one tab bar. */
    readonly within?: SerializedLocator;
    /** Kept only when, for each entry, an element its CSS names inside holds exactly that text: a list's row by what it shows. */
    readonly has?: readonly ContentFilter[];
  };

  /** An actor's session as data, which the library sets, removes and applies again. */
  export interface SessionState extends SessionStateShape {}

  /** An IndexedDB database as a `Systems.BrowserDatabase` declares it. */
  export interface IndexedDbShape extends IndexedDbShapeShape {}

  /** What `createObjectStore` receives when the library creates the store. */
  export interface IndexedDbStoreShape extends IndexedDbStoreShapeShape {}

  /** A request of the page, held for the suite to answer or let through. */
  export interface InterceptedRequest extends InterceptedRequestShape {}

  /** What the suite serves in place of the server. */
  export interface InterceptedResponse extends InterceptedResponseShape {}

  /** A mocked incoming socket. */
  export interface WebSocketRouteHandle extends WebSocketRouteHandleShape {}
}

/**
 * `Adapters.` — what a project writes to plug its own technology: an engine for a database, a cache or a bus, and the
 * contracts it passes. An engine is a client behind the port of its model, named by its URL schemes. It is listed in
 * `back()`, and each URL declared after chooses among the built-in engines and those.
 *
 * ```ts
 * export const sqlite = Adapters.sqlEngine({ name: 'sqlite', schemes: ['sqlite'], dialect: sqliteDialect, client: sqliteClient });
 * export const infra = back({ extraEngines: [sqlite] }).withDatabase({ url: process.env['DATABASE_URL'] ?? 'sqlite::memory:' });
 * ```
 */
export const Adapters = {
  /** An engine whose stores hold rows: a client and its dialect, named by URL schemes. */
  sqlEngine: (engine: Omit<Adapters.SqlEngine, 'model'>): Adapters.SqlEngine => ({ ...engine, model: 'sql' }),
  /** An engine whose stores hold documents, named by URL schemes. */
  documentEngine: (engine: Omit<Adapters.DocumentEngine, 'model'>): Adapters.DocumentEngine => ({ ...engine, model: 'document' }),
  /** An engine whose stores hold keys, named by URL schemes. */
  cacheEngine: (engine: Omit<Adapters.CacheEngine, 'model'>): Adapters.CacheEngine => ({ ...engine, model: 'cache' }),
  /** An engine of a message bus, its client built from the configuration of `withBus`. */
  busEngine: (engine: Omit<Adapters.BusEngine, 'model'>): Adapters.BusEngine => ({ ...engine, model: 'bus' }),
  /** The cases an engine passes before its views read the same as on the built-in ones. */
  contracts: {
    /**
     * What a SQL engine must do for a `Systems.SqlDatabase` view to read the same on it as on MySQL
     * and Postgres: read, filter (values as parameters, paths into JSON columns), write to prepare a
     * scenario, observe a table's delta — and, when its dialect declares one, fingerprint a table in a
     * way that moves with the content and not with the order.
     */
    sql: sqlEngineContract,
    /**
     * What a document engine must do for a `Systems.DocumentDatabase` view to read the same on it as
     * on Mongo: nested documents stored as they are, filters by equality and by path, writes to prepare
     * a scenario, a collection's delta — and, when the client declares one, a fingerprint that moves
     * with the content.
     */
    document: documentEngineContract,
    /**
     * What a cache engine must do for a `Systems.Cache` view to read the same on it as on Redis: keys
     * read by pattern with their value (a string, or exactly the fields of a hash), a pattern's delta,
     * keys prepared and deleted, and an expiry that counts as a removal.
     */
    cache: cacheEngineContract,
    /**
     * What a bus engine must do for a `Systems.MessageBus` view to read the same on it as on Kafka or
     * RabbitMQ: one subscription delivers the messages of each watched topic, and of that topic only;
     * a publication resolves once the bus holds it; and observing takes nothing away from another
     * consumer of the same topic — the service under test.
     *
     * The cases recognise their own messages by a marker, so messages left on the bus by an earlier
     * run (a Kafka topic keeps them) do not count. A message already on a topic when the subscription
     * opens is not collected: it would be credited to the first scenario.
     *
     * A message is bytes, carried untouched: a Confluent Avro value starts with a zero byte and a
     * schema id, which no longer read back once turned into text.
     */
    bus: busEngineContract,
  },
  /** The dialects the built-in SQL engines use, to start the dialect of another engine from. */
  dialects: {
    /** MySQL's SQL: backquoted identifiers, `?` parameters, `JSON_EXTRACT` into a JSON column. */
    mysql: mysqlDialect,
    /** PostgreSQL's SQL: double-quoted identifiers, `$1` parameters, `#>>` into a JSON column. */
    postgres: postgresDialect,
  },
} as const;
