// Imported, besides the re-exports below, to build the `Systems` namespace.
import { MailboxSystem } from './mail/mailbox';
import { MessageBusSystem } from './bus/message-bus';
import { PushChannelSystem } from './push/push';
import { BrowserSystem } from './browser/browser';
import { CacheSystem } from './cache/cache';
import { BrowserStorageSystem } from './browser/browser-storage';
import { BrowserDatabaseSystem } from './browser/browser-database';
import { DocumentDatabaseSystem, SqlDatabaseSystem } from './core/tables';
import { ExternalApiSystem } from './http/operations/operation-composite';

export type { Observable, ObservedAs, Occurred, ObservableForm, SemanticFamily, StoredTable, System } from './core/system';
export { together, leavesOf, type CompositeDelta, type NamedPartsDelta, type CompositeMark } from './core/composite';
export { type WindowReader } from './core/window';
export { during, systemKey } from './core/system';
export { Instant, InstantBound, type InstantExpectation, type InstantKind } from './core/instant';

export { JournalObservable, type JournalMark } from './core/journal';
export { MailboxSystem } from './mail/mailbox';
export {
  MessageBusSystem,
  topic,
  TopicMessage,
  type MessageBusDeclaration,
  type TopicDeclaration,
  type TopicDeclarations,
  type TopicGroup,
} from './bus/message-bus';
export { type RegisteredView, type ViewSettings } from './core/declared-views';

export { PushChannelSystem, message, type PushChannelDeclaration, type MessageDeclaration, type MessageGroup } from './push/push';
export { BrowserSystem, type BrowserDeclaration } from './browser/browser';
export {
  BrowserStorageSystem,
  type BrowserStorageDeclaration,
  type StorageKeysDeclarations,
  type StorageKeysGroup,
} from './browser/browser-storage';
export { BrowserDatabaseSystem, type BrowserDatabaseDeclaration, type StoreDeclarations, type StoresGroup } from './browser/browser-database';
export { store, IndexedDbStore, type StoreDeclaration, type StoreOptions } from './browser/indexed-db-store';
export { key, StorageKey, type StorageFormat, type StorageKeyDeclaration } from './browser/storage-key';
export {
  CacheSystem,
  keys,
  type CacheDeclaration,
  type KeysDeclarations,
  type KeySource,
  type KeysDeclaration,
  type KeysGroup,
  type KeysObservable,
} from './cache/cache';
export { RedisDriver, type KeyEntry, type RedisValue, type SetOptions } from './cache/redis.driver';
export { redisClient, type RedisClient, type ScanPage } from './cache/redis-client';
export { StateObservable } from './core/state';

export { diffRows, type RowsDelta } from './core/row-diff';
export { entriesOf } from './core/delta';
export type { KeptNow } from './core/delta';
export type { KeptByTheBrowser } from './browser/kept-by-the-browser';
export { derived } from './core/derived';
export { within, retrying, durationMs, type Within } from './combinators/within';
export { throughout, type Throughout } from './combinators/throughout';
export { immediately, type Immediately } from './combinators/immediately';
export { type OutageStub } from './http/stubbed-queries';

export type { SqlClient, SqlValue, Row } from './sql/clients/sql-client';
export { quote, type Where, type Condition } from './sql/where';
export { SqlDriver, type RowValues } from './sql/sql.driver';
export { type MovedTable, type TableFingerprints } from './sql/table-watch';
export { TableRowsWatch, type PlainRow, type RowChange, type RowsLimits, type TableChange, type WatchedRows } from './sql/row-watch';
export { ApiCalls, callsOffRoutes } from './http/api-calls';
export { httpDriverFor } from './drivers/mounted-drivers';
export { type ResolvedMount } from './drivers/mount-points';
export { mysqlDialect, postgresDialect, type SqlDialect, type SqlCatalog, type SqlFingerprint, type CatalogQuery } from './sql/clients/sql-dialect';
export { Engines, type Engine, type EngineModel, type SqlEngine, type DocumentEngine, type CacheEngine, type BusEngine } from './drivers/engines';
export { type RowKey } from './sql/slice';
export type { Columns } from './sql/column-names';
export { columnTypeOfSql, type ColumnType, type ColumnTypes } from './sql/column-types';
export { type CellTable, type InstantReader } from './sql/seed-cells';
export { DocumentDriver } from './document/document.driver';
export type { Document, DocumentClient } from './document/document-client';
export {
  SqlDatabaseSystem,
  DocumentDatabaseSystem,
  table,
  collection,
  type SqlDatabaseDeclaration,
  type DocumentDatabaseDeclaration,
  type DeclaredView,
  type TableSource,
  type TableDeclaration,
  type TableDeclarations,
  type TableGroup,
  type Facets,
  type SeedOptions,
} from './core/tables';
export { mysql2Client } from './sql/clients/mysql2.client';
export { pgClient } from './sql/clients/pg.client';
export { mongodbClient, type MongoDb, type MongoCollection, type MongoUrlConfig } from './document/mongo-client';

export type { HttpClient } from './http/http-client';
export { fetchClient } from './http/http-client';
export { WiremockDriver } from './http/wiremock.driver';
export type { ExternalApiDriver, RecordedRequest, SeenRequest, StubDefinition } from './http/external-api.driver';
export type { ServedFile, ServedFileFacts, ServedFileOptions } from './http/served-file';

export { decodeBody } from './http/body-decoding';
export { BrowserApiDriver } from './browser/browser-api.driver';
export { type DeepPartial } from './http/deep-merge';
export type { BrowserNetwork, InterceptedRequest, InterceptedResponse, WebSocketRouteHandle } from './browser/browser-api.driver';
export { Operation, Query, routeOf } from './http/operations/operation';
export { ExternalApiSystem, OperationComposite } from './http/operations/operation-composite';
export { BodyMatcher, BodyStubber } from './http/operations/stubs';
export { AfterWriteBodyMatcher, AfterWriteStubber, type ReadRule } from './http/operations/after-write';

export { type ApiRoute } from './http/operations/recorded-calls';
export type {
  CommandDeclaration,
  QueryDeclaration,
  OperationDeclaration,
  PathParams,
  ParamsOf,
  QueryNamesOf,
  ResponseOf,
  ResponseBuilder,
  OperationDefinition,
  OperationMatch,
  StubbedResponse,
} from './http/operations/operation-types';

export type { MessageBusClient, BusMessage, BusBacklog, BusTap, ObservedMessage, TapDrain, TapOptions } from './bus/clients/message-bus-client';
export { MessageBusDriver, type MessageBusDriverOptions, type Settling, type SettleClock } from './bus/message-bus.driver';
export { confluentKafkaClient, type ConfluentConfig } from './bus/clients/kafka.client';
export { amqplibClient, type AmqpConfig } from './bus/clients/amqp.client';
export { kafkaBrokersOf } from './bus/bus-url';

export type { PushClient, PushedMessage } from './push/push-client';
export type { FrameCodec, FrameConvention } from './push/transports/frame-codec';
export type { PushTransport, PushTransports, ServerSentEventsPush, SocketIoAuth, SocketIoPush, WebSocketPush } from './push/transports/push-transports';
export { PushDriver } from './push/push.driver';
export { type SentToService } from './core/sent-to-service';

export type { BrowserClient, BrowserConditions, DomProjection, DomApparition, IndexedDbShape, IndexedDbStoreShape, SerializedLocator, SessionCookie, SessionState, StorageArea } from './browser/browser-client';
export { BrowserDriver, SnapshotObservable, type PresentReading, type ScreenPresence } from './browser/browser.driver';
export type {
  DomKeyframe,
  OutcomeHighlight,
  ReplayHighlight,
  ReplayInteractive,
  ReplayScreenFacts,
  ReplayOverlay,
  ReplayAssets,
  ReplayBox,
  ReplayCapture,
  ReplayGesture,
  ReplayTarget,
  ReplayVerb,
} from './browser/replay';

export { sqlDriver, documentDriver, cacheDriver, busDriver, httpDriver, type InjectedDrivers, type Instances, useDrivers } from './drivers/driver-registry';

export { Drivers, type MockBaseline } from './drivers/drivers';
export type { BusConfig, MessageFactory } from './bus/bus-config';

export {
  back,
  BackInfra,
  type BackConfig,
  type SendRequest,
  type PublishEvent,
  type OutgoingHttpRequest,
  type HttpResponse,
  type HttpResponseHeaders,
  type StoreConfig,
} from './drivers/back';

// Discoverable through autocompletion without knowing the class names.
export const Systems = {
  Mailbox: MailboxSystem,
  MessageBus: MessageBusSystem,
  PushChannel: PushChannelSystem,
  Browser: BrowserSystem,
  BrowserStorage: BrowserStorageSystem,
  BrowserDatabase: BrowserDatabaseSystem,
  Cache: CacheSystem,
  SqlDatabase: SqlDatabaseSystem,
  DocumentDatabase: DocumentDatabaseSystem,
  ExternalAPI: ExternalApiSystem,
} as const;
export { type ReceivedCall } from './http/received-call';
export type { BoundOperations, ComposedSystem, DeclaredSystemClass } from './http/operations/operation-composite';
export type { OperationDeclarations, SystemDeclaration } from './http/operations/operation-types';

// The contracts an engine passes before its views read the same as on the built-in ones.
export { eventually, type ContractCase, expectThat, expectSame } from './contracts/contract';
export { sqlEngineContract, type SqlContractOptions } from './contracts/sql.contract';
export { documentEngineContract, type DocumentContractOptions } from './contracts/document.contract';
export { cacheEngineContract, type CacheContractOptions } from './contracts/cache.contract';
export { busEngineContract, SCENARIO_BUS_BOUND_MS, type BusContractOptions } from './contracts/bus.contract';
export { BUS_ASSIGNMENT_BOUND_MS } from './bus/clients/message-bus-client';
