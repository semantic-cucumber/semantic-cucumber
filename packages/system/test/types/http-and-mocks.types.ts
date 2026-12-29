import { Operation, type ApiRoute, type BackConfig, type BoundOperations, type CommandDeclaration, type ComposedSystem, type DeclaredSystemClass, type DeepPartial, type ExternalApiDriver, type HttpResponse, type HttpResponseHeaders, type MockBaseline, type OperationDeclaration, type OperationDeclarations, type OperationDefinition, type OperationMatch, type ParamsOf, type PathParams, type QueryDeclaration, type QueryNamesOf, type ReadRule, type ReceivedCall, type RecordedRequest, type ResponseOf, type ServedFile, type ServedFileFacts, type ServedFileOptions, type StubbedResponse, type StubDefinition, type SystemDeclaration } from '../../src/index';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';
import type { Adapters } from '../../src/adapters';

/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
interface Order {
  readonly orderId: string;
  readonly customer: { readonly name: string; readonly city: string };
  readonly skus: readonly string[];
}

const PLACED_ORDER: Order = { orderId: 'A-1', customer: { name: 'Ann', city: 'Lyon' }, skus: ['mug'] };

export const outgoing: Adapters.OutgoingHttpRequest = { method: 'POST', path: '/orders', headers: {}, body: PLACED_ORDER };
// @ts-expect-error — a request says its headers, none being an empty object.
export const requestWithoutHeaders: Adapters.OutgoingHttpRequest = { method: 'POST', path: '/orders' };

export const responseHeaders: HttpResponseHeaders = { 'set-cookie': ['session=1'], 'content-type': 'application/json', etag: 'v1' };
// @ts-expect-error — cookies are a list, which a comma cannot join.
export const joinedCookies: HttpResponseHeaders = { 'set-cookie': 'session=1' };

export const response: HttpResponse<Order> = { status: 201, headers: responseHeaders, body: PLACED_ORDER };
// @ts-expect-error — the body of a response has the declared type.
export const responseOfAnotherBody: HttpResponse<Order> = { status: 201, headers: responseHeaders, body: 'A-1' };

export const send: Adapters.SendRequest = async (request) => ({ status: 200, headers: {}, body: request.path });
// @ts-expect-error — a transport gives the status, the headers and the body.
export const sendingBlindly: Adapters.SendRequest = async () => ({ status: 200 });

export const backWithItsTransport: BackConfig = { baseUrl: 'http://localhost:8080', send };
// @ts-expect-error — the transport of a back end is a function.
export const backWithAnAddressedTransport: BackConfig = { send: 'http://localhost:8080' };

export const baseline: MockBaseline = { mappings: 'mocks/mappings', files: 'mocks/files' };
// @ts-expect-error — a baseline points at one folder of mappings.
export const severalBaselines: MockBaseline = { mappings: ['mocks/orders', 'mocks/products'] };

export const servedImage: ServedFile = { name: 'mug.png', contentType: 'image/png', bytes: new Uint8Array() };
// @ts-expect-error — a file is served by its bytes.
export const servedText: ServedFile = { name: 'mug.png', contentType: 'image/png', bytes: 'AAAA' };

export const servedFacts: ServedFileFacts = { name: 'mug.png', contentType: 'image/png', size: 12 };
// @ts-expect-error — the journal keeps the size of a file, for want of its bytes.
export const factsWithoutSize: ServedFileFacts = { name: 'mug.png', contentType: 'image/png' };

export const servedAs: ServedFileOptions = { contentType: 'image/avif' };
// @ts-expect-error — a file is served under one type.
export const servedAsSeveral: ServedFileOptions = { contentType: ['image/avif', 'image/png'] };

declare const recorded: RecordedRequest;
export const calledAddress: string = recorded.url;
// @ts-expect-error — the body of a call is what the application sent, unknown until it is checked.
export const trustedBody: Order = recorded.body;

export const stub: StubDefinition = { name: 'shop:readOrder', match: { method: 'GET', path: '/orders/:orderId' }, where: { orderId: 'A-1' }, response: { status: 200, body: PLACED_ORDER } };
// @ts-expect-error — a mock answers something.
export const silentStub: StubDefinition = { name: 'shop:readOrder', match: { method: 'GET', path: '/orders/:orderId' } };

export const mocks: ExternalApiDriver = {
  loadBaseline: async () => undefined,
  stub: async () => undefined,
  placed: () => undefined,
  recorded: async () => [recorded],
  everything: async () => [recorded],
};
// @ts-expect-error — a driver of mocks reads the calls it received.
export const deafMocks: ExternalApiDriver = { loadBaseline: async () => undefined, stub: async () => undefined, placed: () => undefined };

export const intercepted: Adapters.InterceptedRequest = { method: 'GET', url: 'http://localhost/api/orders', headers: {}, body: '' };
// @ts-expect-error — a call of the page carries its body, empty when it has none.
export const interceptedWithoutBody: Adapters.InterceptedRequest = { method: 'GET', url: 'http://localhost/api/orders', headers: {} };

export const interceptedAnswers: readonly Adapters.InterceptedResponse[] = [{ status: 200, body: '[]', contentType: 'application/json' }, { status: 200, body: new Uint8Array() }];
// @ts-expect-error — the page receives a text or bytes, never an object.
export const answeredObject: Adapters.InterceptedResponse = { status: 200, body: PLACED_ORDER };

export const pageSocket: Adapters.WebSocketRouteHandle = { send: async () => undefined, onMessage: () => undefined };
// @ts-expect-error — a socket of the page is listened to as well.
export const mutePageSocket: Adapters.WebSocketRouteHandle = { send: async () => undefined };

export const network: Adapters.BrowserNetwork = { route: async (handle) => void handle(intercepted), routeWebSocket: () => pageSocket };
// @ts-expect-error — the interception gives the socket it captured.
export const networkWithoutSocket: Adapters.BrowserNetwork = { route: async () => undefined, routeWebSocket: () => undefined };

export const touch: DeepPartial<Order> = { customer: { city: 'Paris' }, skus: ['mug', 'lamp'] };
// @ts-expect-error — a touch keeps the type of the field, at any depth.
export const mistypedTouch: DeepPartial<Order> = { customer: { city: 75 } };

export const shipped: ReadRule<Order> = (served, write) => ({ ...served, orderId: write.url });
// @ts-expect-error — a rule answers what the read answers.
export const ruleOfAnotherAnswer: ReadRule<Order> = () => 'A-1';

export const route: ApiRoute = { method: 'GET', path: '/orders/:orderId' };
// @ts-expect-error — a route has a method and a path.
export const routeWithoutMethod: ApiRoute = { path: '/orders/:orderId' };

export const orderMatch: OperationMatch = { method: 'POST', path: '/orders', body: { matches: [{ express: true }] } };
// @ts-expect-error — a call is recognised by data, never by a function.
export const matchByFunction: OperationMatch = { method: 'POST', path: '/orders', body: () => true };

export const placeOrderDefinition: OperationDefinition = { description: 'Place an order', match: orderMatch, response: PLACED_ORDER };
// @ts-expect-error — an operation is described in the words of the business.
export const undescribedOperation: OperationDefinition = { match: orderMatch };

export const placeOrder: CommandDeclaration<'orderId', 'format', Order> = { kind: 'command', definition: placeOrderDefinition };
// @ts-expect-error — a command is no query.
export const commandThatReads: CommandDeclaration = { kind: 'query', definition: placeOrderDefinition };

export const readOrder: QueryDeclaration<'orderId', 'format', Order> = { kind: 'query', definition: placeOrderDefinition };
// @ts-expect-error — a query is no command.
export const queryThatWrites: QueryDeclaration = { kind: 'command', definition: placeOrderDefinition };

export const declarations: readonly OperationDeclaration<string>[] = [placeOrder, readOrder];
// @ts-expect-error — an operation is a command or a query.
export const unknownOperation: OperationDeclaration = { kind: 'subscription', definition: placeOrderDefinition };

const LINE_OF_AN_ORDER = {
  description: 'Read a line of an order',
  match: { method: 'GET', path: '/orders/:orderId/lines/:sku' },
  query: ['format'],
  response: PLACED_ORDER,
} as const;
type LineOfAnOrder = typeof LINE_OF_AN_ORDER;

export const pathParameters: readonly PathParams<'/orders/:orderId/lines/:sku'>[] = ['orderId', 'sku'];
// @ts-expect-error — the path names its parameters, to the letter.
export const misspelledParameter: PathParams<'/orders/:orderId/lines/:sku'> = 'orderID';

// A name ends where the runtime ends it, at the first character that is no unaccented letter, digit or underscore.
export const extensionAfterTheName: PathParams<'/files/:name.json'> = 'name';
// @ts-expect-error — the extension is no part of the name.
export const extensionInTheName: PathParams<'/files/:name.json'> = 'name.json';
export const twoNamesOfOneSegment: readonly PathParams<'/flights/:from-:to/seats'>[] = ['from', 'to'];
// @ts-expect-error — a hyphen ends a name.
export const hyphenInTheName: PathParams<'/flights/:from-:to'> = 'from-:to';
export const underscoreAndDigits: PathParams<'/users/:user_id2'> = 'user_id2';
// @ts-expect-error — a colon no name follows names nothing.
export const colonBeforeADigit: PathParams<'/at/10:30'> = '30';

export const everyParameter: readonly ParamsOf<LineOfAnOrder>[] = ['orderId', 'sku', 'format'];
// @ts-expect-error — an operation has the parameters of its path and of its query only.
export const undeclaredParameter: ParamsOf<LineOfAnOrder> = 'page';

export const queryName: QueryNamesOf<LineOfAnOrder> = 'format';
// @ts-expect-error — a parameter of the path is none of the query.
export const pathNameInTheQuery: QueryNamesOf<LineOfAnOrder> = 'orderId';

export const baseResponse: ResponseOf<LineOfAnOrder> = PLACED_ORDER;
// @ts-expect-error — an operation answers the type of its base response.
export const anotherResponse: ResponseOf<LineOfAnOrder> = 'A-1';

export const stubbed: StubbedResponse = { status: 200, body: PLACED_ORDER, priority: 1 };
// @ts-expect-error — a response has a status.
export const responseWithoutStatus: StubbedResponse = { body: PLACED_ORDER };

const shopOperations = {
  cancelOrder: Operation.command({ description: 'Cancel an order', match: { method: 'DELETE', path: '/orders/:orderId' } }),
  readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' }, query: ['format'] }),
};

export const declaredOperations: OperationDeclarations = shopOperations;
// @ts-expect-error — an operation is declared, not only routed.
export const routedOperations: OperationDeclarations = { readOrder: route };

export const shop: SystemDeclaration<typeof shopOperations> = { name: 'shop', backend: 'orders', operations: shopOperations };
// @ts-expect-error — a system of operations declares them.
export const shopWithoutOperations: SystemDeclaration<typeof shopOperations> = { name: 'shop' };

declare const operations: BoundOperations<typeof shopOperations>;
export const placedForOneOrder: Promise<void> = operations.readOrder.whenParams({ orderId: 'A-1' }).succeedsWith(200);
// @ts-expect-error — an undeclared operation does not exist.
void operations.refundOrder;

declare const composedShop: ComposedSystem<ExternalApiSystem, typeof shopOperations>;
export const cancellations: Promise<readonly RecordedRequest[]> = composedShop.since(new Map()).then((delta) => delta.cancelOrder);
// @ts-expect-error — an undeclared operation is none of the system's.
void composedShop.refundOrder;

export const ShopSystem: DeclaredSystemClass<typeof ExternalApiSystem, typeof shopOperations> = ExternalApiSystem.with(shop);
// @ts-expect-error — the instance a declared class creates has the declared operations only.
void ShopSystem.create().refundOrder;

declare const received: ReceivedCall<'orderId', 'format'>;
export const routed: string = received.params.orderId;
// @ts-expect-error — a query parameter is not one of the route.
void received.params.format;
