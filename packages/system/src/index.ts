// Imported, besides the re-exports below, to build the `Systems` namespace.
import { MailboxSystem } from './mail/mailbox';
import { MessageBusSystem } from './bus/message-bus';
import { PushChannelSystem } from './push/push';
import { CacheSystem } from './cache/cache';
import { BrowserStorageSystem } from './browser/browser-storage';
import { BrowserDatabaseSystem } from './browser/browser-database';
import { DocumentDatabaseSystem, SqlDatabaseSystem } from './core/tables';
import { ExternalApiSystem } from './http/operations/operation-composite';

export type { BuiltBySemanticCucumber } from './core/built-by-library';
export type { Observable, ObservedAs, ObservableForm, SemanticFamily, StoredTable, System } from './core/system';
export { together, type CompositeDelta, type NamedPartsDelta, type CompositeMark } from './core/composite';

export type { JournalMark, JournalObservable } from './core/journal';
export type { StateObservable } from './core/state';
export { type MailboxSystem } from './mail/mailbox';
export { type MessageBusSystem, topic, type TopicMessage, type MessageBusDeclaration, type TopicDeclaration, type TopicDeclarations, type TopicGroup } from './bus/message-bus';
export { type ViewSettings } from './core/declared-views';

export { type PushChannelSystem, pushMessage, type PushChannelDeclaration, type MessageDeclaration, type MessageGroup } from './push/push';
export { type BrowserStorageSystem, type BrowserStorageDeclaration, type StorageKeysDeclarations, type StorageKeysGroup } from './browser/browser-storage';
export { type BrowserDatabaseSystem, type BrowserDatabaseDeclaration, type StoreDeclarations, type StoresGroup } from './browser/browser-database';
export { indexedStore, type IndexedDbStore, type StoreDeclaration, type StoreOptions } from './browser/indexed-db-store';
export { storageKey, type StorageKey, type StorageFormat, type StorageKeyDeclaration } from './browser/storage-key';
export { type CacheSystem, cacheKeys, type CacheDeclaration, type KeysDeclarations, type KeysDeclaration, type KeysGroup, type KeysObservable } from './cache/cache';
export { type CacheDriver, type KeyEntry, type CacheValue, type SetOptions } from './cache/cache.driver';

export { type RowsDelta } from './core/row-diff';
export { entriesOf } from './core/delta';
export type { KeptNow } from './core/delta';
export type { KeptByTheBrowser } from './browser/kept-by-the-browser';
export { derived } from './core/derived';
export { within, retrying, type Within } from './combinators/within';
export { throughout, type Throughout } from './combinators/throughout';
export { immediately, type Immediately } from './combinators/immediately';

export type { SqlValue, Row } from './sql/clients/sql-client';
export { type Where } from './sql/where';
export { type SqlDriver, type RowValues } from './sql/sql.driver';
export { type RowKey } from './sql/slice';
export type { Columns } from './sql/column-names';
export { type ColumnType, type ColumnTypes } from './sql/column-types';
export { type CellTable } from './sql/seed-cells';
export { type DocumentDriver } from './document/document.driver';
export type { DeclaredView } from './core/view-declaration';
export {
  type SqlDatabaseSystem,
  type DocumentDatabaseSystem,
  table,
  collection,
  type SqlDatabaseDeclaration,
  type DocumentDatabaseDeclaration,
  type TableDeclaration,
  type TableDeclarations,
  type TableGroup,
  type Facets,
  type SeedOptions,
} from './core/tables';

export type { ExternalApiDriver, RecordedRequest, StubDefinition } from './http/external-api.driver';
export type { ServedFile, ServedFileFacts, ServedFileOptions } from './http/served-file';

export { type DeepPartial } from './http/deep-merge';
export { Operation, type Command, type Query } from './http/operations/operation';
export { type ExternalApiSystem, type OperationComposite } from './http/operations/operation-composite';
export { type BodyMatcher, type BodyStubber } from './http/operations/stubs';
export { type AfterWriteBodyMatcher, type AfterWriteStubber, type ReadRule } from './http/operations/after-write';

export { type ApiRoute } from './http/operations/recorded-calls';
export type {
  CommandDeclaration,
  QueryDeclaration,
  OperationDeclaration,
  PathParams,
  ParamsOf,
  QueryNamesOf,
  ResponseOf,
  OperationDefinition,
  OperationMatch,
  HttpMethod,
  StubbedResponse,
} from './http/operations/operation-types';

export { type MessageBusDriver } from './bus/message-bus.driver';

export type { FrameConvention } from './push/transports/frame-codec';
export type { PushTransport, PushTransports, ServerSentEventsPush, SocketIoAuth, SocketIoPush, WebSocketPush } from './push/transports/push-transports';
export { type PushDriver } from './push/push.driver';

export type { SessionCookie, StorageArea } from './browser/browser-client';
export { type SnapshotObservable, type PresentReading, type ScreenPresence } from './browser/browser.driver';

export type { MockBaseline } from './drivers/drivers';
export { front, type FrontInfra, type PlaywrightBrowserClientConfig } from './drivers/front';
export type { MessageFactory } from './bus/bus-config';

export { back, type BackInfra, type BackConfig, type PublishMessage, type HttpResponse, type HttpResponseHeaders, type StoreConfig } from './drivers/back';

// Discoverable through autocompletion without knowing the class names.
/** One family per kind of system. `create` declares a system, `with` declares one that has methods of your own. */
export const Systems = {
  /** The mails the application sends through a mailing API, checked with `.sent`. */
  Mailbox: MailboxSystem,
  /** The topics of a broker the application publishes to, checked with `.sent`. To push to its clients, use `PushChannel`. */
  MessageBus: MessageBusSystem,
  /** The messages sent on a real-time channel, checked with `.sent`. A back suite observes what the server pushes, a front suite what the page sends. For a broker, use `MessageBus`. */
  PushChannel: PushChannelSystem,
  /** Keys of `localStorage`, `sessionStorage` or cookies. For IndexedDB, use `BrowserDatabase`. */
  BrowserStorage: BrowserStorageSystem,
  /** The stores of an IndexedDB database in the browser. For values kept under a key, use `BrowserStorage`. */
  BrowserDatabase: BrowserDatabaseSystem,
  /** The keys of a server cache such as Redis, declared by pattern. */
  Cache: CacheSystem,
  /** The tables of a MySQL or Postgres database. */
  SqlDatabase: SqlDatabaseSystem,
  /** The collections of a document database. For tables, use `SqlDatabase`. */
  DocumentDatabase: DocumentDatabaseSystem,
  /** An HTTP API the application calls, mocked by the scenario and checked with `.requested`. */
  ExternalApi: ExternalApiSystem,
} as const;
export { type ReceivedCall } from './http/received-call';
export type { BoundOperations, ComposedSystem, DeclaredSystemClass } from './http/operations/operation-composite';
export type { OperationDeclarations, SystemDeclaration } from './http/operations/operation-types';

