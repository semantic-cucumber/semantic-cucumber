import type { SemanticOptions } from '@semantic-cucumber/cucumber';
import { back, front, immediately, Operation, Systems, storageKey, cacheKeys, indexedStore, table, type PlaywrightBrowserClientConfig, type FrontInfra, type IndexedDbStore, type KeysObservable, type StorageKey, type MessageBusDriver, type PushDriver, type SqlDriver, type DocumentDriver, type CacheDriver } from '@semantic-cucumber/system';
import type * as entry from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '@semantic-cucumber/playwright';
import { BrowserReplay, type BrowserReplayOptions, type FetchAsset, type FetchedAsset, type GestureAbout, type PageScripting } from '@semantic-cucumber/replay';
import { restoreSnapshot, type SharedNode } from '@semantic-cucumber/replay/snapshot-restore';
import { ActorProperty, Actors, Messages, Given, Then, UseCases, When, type Actor, type UIActor } from '@semantic-cucumber/cucumber';
import { Actors as ActorsOfAFront } from '@semantic-cucumber/cucumber/front';

// Compiled, never run, against the packages as built: a stale dist proves nothing, so build them before the typecheck.
// The members that carry a declared type are read by no code, so the sources compile either way. Only the published
// declarations, from which the build strips what is marked internal, show whether the type survives.

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type OrderRow = {
  readonly id: string;
  readonly total: number;
};

const orders = Systems.SqlDatabase.create({ name: 'db:orders', tables: { orders: table<OrderRow>('orders', { key: 'id' }) } });
const readRows: Same<Awaited<ReturnType<typeof orders.tables.orders.rows>>, OrderRow[]> = true;
void orders.tables.orders.insert({ id: 'A-1', total: 3 });
// @ts-expect-error — a seed writes the columns of the declared row.
void orders.tables.orders.insert({ reference: 'A-1' });

const carts = Systems.Cache.create({ name: 'cache:carts', keys: { carts: cacheKeys<{ items: string }>('cart:*') } });
const cartValues: Same<typeof carts.keys.carts, KeysObservable<{ items: string }>> = true;

interface Note {
  readonly id: string;
  readonly text: string;
}

const sessionStorage = Systems.BrowserStorage.create({ name: 'storage:tab', area: 'sessionStorage', keys: { draft: storageKey<number>('draft') } });
const draftValue: Same<typeof sessionStorage.keys.draft, StorageKey<number>> = true;

const notes = Systems.BrowserDatabase.create({ name: 'storage:notes', databaseName: 'notes', version: 1, stores: { notes: indexedStore<Note>('notes', { keyPath: 'id' }) } });
const noteRecord: Same<typeof notes.stores.notes, IndexedDbStore<Note>> = true;

const albumById = Operation.query({ description: 'Read an album', match: { method: 'GET', path: '/api/albums/:id' } });
const removePhotos = Operation.command({ description: 'Take photos out of an album', match: { method: 'POST', path: '/api/albums/:id/remove' } });
const albums = Systems.ExternalApi.create({ name: 'albums', operations: { albumById, removePhotos } });
void albums.albumById.after(albums.removePhotos.whenParams({ id: '7' }));
// @ts-expect-error — a read waits for a write, never for another read.
void albums.albumById.after(albums.albumById.whenParams({ id: '7' }));

// A command and a query are declared by `Operation`, and each is an instance of the class of its name.
const operationBuilders: Same<keyof typeof Operation, 'command' | 'query'> = true;
const removal: entry.Command<'id'> = albums.removePhotos;
const read: entry.Query<'id'> = albums.albumById;
void [operationBuilders, removal, read];

// What a project can build or call from the entry. The rest is named in an annotation, or not at all.
type EntryValues =
  | 'back' | 'front' | 'table' | 'collection' | 'topic' | 'pushMessage' | 'storageKey' | 'cacheKeys' | 'indexedStore'
  | 'derived' | 'together' | 'entriesOf' | 'within' | 'retrying' | 'throughout' | 'immediately'
  | 'Systems' | 'Operation';
const entryValues: Same<keyof typeof entry, EntryValues> = true;

// The clients of the drivers and the settling of a bus are the library's own, no project names them.
// @ts-expect-error
declare const leftBrowserDriver: entry.BrowserDriver;
// @ts-expect-error
declare const leftBrowserApiDriver: entry.BrowserApiDriver;
// @ts-expect-error
declare const leftWiremockDriver: entry.WiremockDriver;
// @ts-expect-error
declare const leftMongoDb: entry.MongoDb;
// @ts-expect-error
declare const leftMongoCollection: entry.MongoCollection;
// @ts-expect-error
declare const leftSettleClock: entry.SettleClock;
// @ts-expect-error
declare const leftSettling: entry.Settling;
// @ts-expect-error
declare const leftBusOptions: entry.MessageBusDriverOptions;

// The library opens, watches, settles and closes a driver: a view reads and writes through it.
declare const busDriver: MessageBusDriver;
declare const pushDriver: PushDriver;
declare const sqlDriver: SqlDriver;
declare const documentDriver: DocumentDriver;
declare const cacheDriver: CacheDriver;
void [busDriver.publish, pushDriver.send, sqlDriver.rows];
// @ts-expect-error
void busDriver.watch;
// @ts-expect-error
void busDriver.open;
// @ts-expect-error
void busDriver.settle;
// @ts-expect-error
void busDriver.close;
// @ts-expect-error
void busDriver.reset;
// @ts-expect-error
void busDriver.forgetPublished;
// @ts-expect-error
void pushDriver.watch;
// @ts-expect-error
void pushDriver.refusal;
// @ts-expect-error
void pushDriver.endScenario;
// @ts-expect-error
void pushDriver.reset;
// @ts-expect-error
void pushDriver.close;
// @ts-expect-error
void sqlDriver.close;
// @ts-expect-error
void documentDriver.close;
// @ts-expect-error
void cacheDriver.close;

declare const browserClient: Adapters.BrowserClient;
void browserClient;

const orderPaid = Messages.create<{ orderId: string }>({ topic: 'payments', name: 'OrderPaid', key: (payload) => payload.orderId });
const shipOrder = UseCases.create({
  description: 'Ship an order',
  http: { route: { method: 'POST', path: '/shipments' }, access: 'authenticated', exec: (http, { orderId }: { orderId: string }) => http.call({ body: { orderId } }) },
  message: orderPaid,
});
declare const clerk: Actor;
declare const shopper: UIActor;
void shopper.click;
// @ts-expect-error — the exec of a screen performs no use case.
void shopper.performs;
// @ts-expect-error — nor does it read the result of one.
void shopper.resultOf;
// @ts-expect-error — an actor plays a use case where a step lets it, never by itself.
void clerk.performs;
// @ts-expect-error — nor does it read its result by itself.
void clerk.resultOf;
// @ts-expect-error — what an actor presents is read by the library, never by a step.
void clerk.credentials;
// @ts-expect-error — it signs in at its first act, no step asks for it.
void clerk.authenticate;
// @ts-expect-error — it is signed out by Given.ActorSignedOut.
void clerk.signOut;
// @ts-expect-error — its scopes are read by the library.
void clerk.scopes;
// @ts-expect-error — its roles are read by its class.
void clerk.roles;
// @ts-expect-error — how the phrase designates it is known to its class.
void clerk.unnamed;
// @ts-expect-error — its roles are given by Given.ActorHasRoles.
void clerk.assignRoles;

class Shipper extends Actors.Human {
  warehouse = 'north';
  protected override roles = ['shipping'];
  protected override credentials(): { headers: { role: string } } {
    return { headers: { role: this.roles.join() } };
  }
  protected override scopes(): readonly string[] {
    return [this.warehouse];
  }
  protected ships(): void {
    void [this.assignRoles, this.authenticate, this.signOut];
    // @ts-expect-error — its class describes who it is, the step says what it does.
    void this.performs;
    // @ts-expect-error — nor does it read what a use case returned.
    void this.resultOf;
  }
}
const greets = (actor: Actor): string => actor.name;
const locates = (shipper: Shipper): string => shipper.warehouse;

When.ActorPerforms<{ shipper: Shipper; other: Actor }>('the shipper sends an order', async ({ shipper, other }) => {
  void [greets(shipper), locates(shipper), other.name];
  const { status } = await shipper.performs(shipOrder, { orderId: 'o-1' });
  const read: number = status;
  void read;
  // @ts-expect-error — the input is the one the use case declares, even when a message triggers it too.
  void shipper.performs(shipOrder, { reference: 'o-1' });
  // @ts-expect-error — a When reads no result: a Then does.
  void shipper.resultOf;
  // @ts-expect-error — performs taken off its actor has no one to act.
  void (0, shipper.performs)(shipOrder, { orderId: 'o-1' });
}).via('by hand', ({ shipper }) => shipper.performs(shipOrder, { orderId: 'o-2' }));

When.ActorPerforms('the {actor} sends an order', ({ actor }) => actor.performs(shipOrder, { orderId: 'o-1' }));

class Reader extends ActorsOfAFront.Human {
  card = 'r-1';
  protected override async authenticate(): Promise<void> {
    await this.navigate('/sign-in');
  }
}
const cardOf = (reader: Reader): string => reader.card;

When.ActorInteractsWithUI<{ reader: Reader }>('the reader opens the shelf', async ({ reader }) => {
  await reader.navigate('/shelf');
  void [greets(reader), cardOf(reader)];
}).via('by the keyboard', ({ reader }) => reader.press('s'));

When.ActorPerforms<{ reader: Reader }>('the reader sends an order', ({ reader }) => {
  // @ts-expect-error — a use case is played, no gesture is made beside it.
  void reader.click;
  return reader.performs(shipOrder, { orderId: 'o-1' });
});

When.ActorPerforms('the {actor} cancels an order', ({ actor }) => {
  // @ts-expect-error — whoever the actor is, a use case is played without a gesture beside it.
  void actor.click;
});

When.ActorInteractsWithUI<{ shipper: Shipper }>('the shipper opens the menu', ({ shipper }) => {
  void [greets(shipper), locates(shipper)];
  // @ts-expect-error — an actor of a back has no gesture, whatever the step.
  void shipper.click;
  // @ts-expect-error — gestures play no use case.
  void shipper.performs;
  // @ts-expect-error — nor do they read the result of one.
  void shipper.resultOf;
}).via('by the keyboard', ({ shipper }) => {
  // @ts-expect-error — each way is given the same actor.
  void shipper.performs;
});

When.ActorInteractsWithUI('the {actor} opens the menu', ({ actor }) => {
  void greets(actor);
  // @ts-expect-error — whoever the actor is, gestures play no use case.
  void actor.performs;
  // @ts-expect-error — nor do they read the result of one.
  void actor.resultOf;
});

Then.Fact<{ shipper: Shipper }>('the shipment is recorded')
  .createdIn(orders.tables.orders, (created, { shipper }) => {
    void [greets(shipper), locates(shipper)];
    created.should.contain({ id: shipper.resultOf(shipOrder).status.toString() });
    // @ts-expect-error — a check plays no use case.
    void shipper.performs;
  })
  .not.updatedIn(orders.tables.orders, immediately(), (updated, { shipper }) => updated.where({ after: { id: String(shipper.resultOf(shipOrder).status) } }));

Then.Result<{ shipper: Shipper }>('the shipper is answered').of(shipOrder, (result, { shipper }) => {
  void [result.status, greets(shipper), locates(shipper)];
  // @ts-expect-error — the result is given first.
  void shipper.resultOf;
});

Given.ActorHasRoles<{ shipper: Shipper }>('the shipper runs the warehouse', ['manager'], async ({ shipper }) => {
  void [greets(shipper), locates(shipper)];
  await shipper.assignRoles(['manager', 'shipping']);
  // @ts-expect-error — the step assigns roles, it reads nothing else of the actor's identity.
  void shipper.credentials;
});
Given.ActorHasRoles('the {actor} runs the warehouse', ['manager'], ({ actor }) => actor.assignRoles(['manager']));

Given.ActorHasAccessToScope<{ shipper: Shipper }>('the shipper has the north warehouse', 'warehouse', ({ shipper }) => {
  // @ts-expect-error — roles are assigned under Given.ActorHasRoles alone.
  void shipper.assignRoles;
  return [locates(shipper)];
});

const unconfirmedEmail = new ActorProperty('unconfirmed email', { establish: () => undefined });
Given.ActorHasProperty('the {actor} has not confirmed their email', unconfirmedEmail);

void [readRows, cartValues, draftValue, noteRecord];

const browserConfiguration: PlaywrightBrowserClientConfig = { baseUrl: 'http://localhost:4300', headless: true, replay: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' };
// @ts-expect-error — the client takes the options it names, and no other of the browser's.
const unknownBrowserOption: PlaywrightBrowserClientConfig = { viewport: { width: 1280, height: 720 } };

class ShopBrowserClient extends PlaywrightBrowserClient {
  openTheMenu(): Promise<void> {
    return this.page.getByRole('button', { name: 'Menu' }).click();
  }
}
const shopFront = front({ client: new ShopBrowserClient(browserConfiguration) });
const shopFrontKeepsItsClient: Same<typeof shopFront, FrontInfra<ShopBrowserClient>> = true;
void shopFront.withExternalApis('interception').client.openTheMenu();
// @ts-expect-error — the client is typed as given.
void shopFront.client.closeTheMenu();
const benchBack = back({ baseUrl: 'http://localhost:3000' });
export const benchSuite: SemanticOptions['infra'][] = [benchBack, shopFront, { activate: () => undefined }];
// @ts-expect-error — the library wires an infra, a project only declares it.
void benchBack.activate;
// @ts-expect-error — the transport is the library's to read.
void benchBack.sendRequest;
// @ts-expect-error — the address of the application is written, not read back.
void benchBack.baseUrl;
// @ts-expect-error — the library publishes the events.
void benchBack.publishMessage;
// @ts-expect-error — the formats are declared on the channel, and read by the library.
void benchBack.messageFactories;
// @ts-expect-error — the library wires an infra, a project only declares it.
void shopFront.activate;
// @ts-expect-error — the library publishes the events.
void shopFront.publishMessage;
// @ts-expect-error — the channel is named in the report by the library.
void shopFront.eventChannel;
// @ts-expect-error — the formats are declared on the channel, and read by the library.
void shopFront.messageFactories;

declare const surface: Adapters.BrowserSurface;
void surface.navigate('/cart');
void surface.routeWebSocket('**/live');
// @ts-expect-error — a client front() takes intercepts the network too.
const surfaceWithoutNetwork: Adapters.BrowserSurface = { ...surface, routeWebSocket: undefined };

const pushingClient: Adapters.MessageToPageClient = { sendMessageToPage: async (topic: string, message: unknown) => void [topic, message], pushChannel: 'SSE' };
// @ts-expect-error — a client that pushes into the page has a sendMessageToPage.
const silentClient: Adapters.MessageToPageClient = { pushChannel: 'SSE' };

interface ElementOfTheTool {
  readonly testId: string;
}
const scripting: PageScripting<ElementOfTheTool> = { run: async <Result>(source: string, element?: ElementOfTheTool): Promise<Result> => [source, element?.testId] as Result };
// @ts-expect-error — a tool runs a script in the page.
const toolWithoutScript: PageScripting<ElementOfTheTool> = {};

const logo: FetchedAsset = { contentType: 'image/png', bytes: new Uint8Array() };
// @ts-expect-error — an asset is read as bytes.
const assetAsText: FetchedAsset = { contentType: 'image/svg+xml', bytes: '<svg/>' };
const fetchAsset: FetchAsset = async (url) => (url.endsWith('.png') ? logo : undefined);
// @ts-expect-error — a download gives an asset, or nothing.
const downloadedAsText: FetchAsset = async () => '<svg/>';
const replayOptions: BrowserReplayOptions = { fetchAsset, assetDeadlineMs: 2_000 };
// @ts-expect-error — a deadline is a number of milliseconds.
const deadlineAsText: BrowserReplayOptions = { assetDeadlineMs: '2s' };

const replay = new BrowserReplay(scripting, replayOptions);
const replayKeepsTheElementsOfTheTool: Same<typeof replay, BrowserReplay<ElementOfTheTool>> = true;
const click: GestureAbout<ElementOfTheTool> = { verb: 'click', element: { testId: 'check-out' } };
void replay.beforeGesture(click);
// @ts-expect-error — a gesture the replay knows how to show.
const unknownGesture: GestureAbout<ElementOfTheTool> = { verb: 'swipe' };
// @ts-expect-error — an element is the handle of the tool, never its selector.
const gestureOnASelector: GestureAbout<ElementOfTheTool> = { verb: 'click', element: '#check-out' };

const sharedNodes: Readonly<Record<string, SharedNode>> = { page: { type: 0, c: ['body'] }, body: { type: 2, tagName: 'body' } };
void restoreSnapshot('page', sharedNodes);
// @ts-expect-error — a node is kept with its fields, by its hash.
void restoreSnapshot('page', { page: 'body' });
// @ts-expect-error — what a shared node holds is checked before it is read.
const tagName: string = sharedNodes['body']!['tagName'];

void [unknownBrowserOption, shopFrontKeepsItsClient, surfaceWithoutNetwork, pushingClient, silentClient, toolWithoutScript, assetAsText, downloadedAsText, deadlineAsText];
void [replayKeepsTheElementsOfTheTool, unknownGesture, gestureOnASelector, tagName];

// Exported without an annotation: a project compiling with `declaration: true` must be able to write each inferred type.
export const exportedEngine = Adapters.sqlEngine({ name: 'sqlite', schemes: ['sqlite'], dialect: Adapters.dialects.postgres, client: (): Adapters.SqlClient => ({ query: async () => [], close: async () => undefined }) });
export const exportedCases = Adapters.contracts.sql({ engine: exportedEngine, url: 'sqlite::memory:' });
export const exportedNamespace = Adapters;
export const exportedBrowserFront = front();
export const exportedDialect = Adapters.dialects.mysql;
// @ts-expect-error — an engine is named by its URL schemes.
export const engineWithoutScheme = Adapters.sqlEngine({ name: 'sqlite', dialect: Adapters.dialects.postgres, client: exportedEngine.client });
