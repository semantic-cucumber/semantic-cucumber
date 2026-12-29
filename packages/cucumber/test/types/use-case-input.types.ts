import { Then, UseCases, Messages, HumanActor, Actors, type HttpResponse, type InputOf, type UseCase } from '../../src/index';

type AnonymousActor = InstanceType<typeof Actors.Anonymous>;

/** Compiled, never run: a `@ts-expect-error` that stops being true becomes an error itself. */
declare class Customer extends HumanActor {
  readonly email: string;
}
declare const customer: Customer;
declare const visitor: AnonymousActor;

const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    route: { method: 'POST', path: '/orders' },
    access: 'authenticated',
    exec: (http, { sku, quantity, gift = false }: { sku: string; quantity: number; gift?: boolean }) => http.call({ body: { sku, quantity, gift } }),
  },
});

export async function anyActorTriesAUseCaseOfARoute(): Promise<void> {
  await customer.performs(placeOrder, { sku: 'mug', quantity: 2 });
  await visitor.performs(placeOrder, { quantity: 2, sku: 'mug', gift: true });
}

UseCases.create({
  description: 'Place an order',
  // @ts-expect-error — the exec of a route receives http and the input, never the actor.
  http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, _customer: Customer, sku: string) => http.call({ body: { sku } }) },
});

export async function theCompilerNamesAWrongInput(): Promise<void> {
  // @ts-expect-error — a key missing.
  await customer.performs(placeOrder, { sku: 'mug' });
  // @ts-expect-error — a key the use case does not know.
  await customer.performs(placeOrder, { sku: 'mug', quantity: 2, qty: 2 });
  // @ts-expect-error — a key of the wrong type.
  await customer.performs(placeOrder, { sku: 'mug', quantity: '2' });
  // @ts-expect-error — the input is an object, no longer a list of values.
  await customer.performs(placeOrder, 'mug', 2);
}

const listOrders = UseCases.create({
  description: 'List the orders',
  http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http) => http.call<{ id: string }[]>() },
});
const listPage = UseCases.create({
  description: 'List a page of the orders',
  http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http, input: { page?: number }) => http.call({ query: `page=${input.page ?? 1}` }) },
});
const anything = UseCases.create({
  description: 'Send anything',
  http: { route: { method: 'POST', path: '/anything' }, access: 'public', exec: (http, input: unknown) => http.call({ body: input }) },
});
const untyped = UseCases.create({
  description: 'Send what is untyped',
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  http: { route: { method: 'POST', path: '/untyped' }, access: 'public', exec: (http, input: any) => http.call({ body: input }) },
});
const pay = UseCases.create({
  description: 'Pay',
  http: { route: { method: 'POST', path: '/payments' }, access: 'authenticated', exec: (http, input: { card: string } | { iban: string }) => http.call({ body: input }) },
});
const maybeFiltered = UseCases.create({
  description: 'List the orders maybe filtered',
  http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http, input: { status: string } | undefined) => http.call({ query: `status=${input?.status ?? ''}` }) },
});
const optionallyFiltered = UseCases.create({
  description: 'List the orders optionally filtered',
  http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http, input?: { status: string }) => http.call({ query: `status=${input?.status ?? ''}` }) },
});
const saidVoid = UseCases.create({
  description: 'Ping',
  http: { route: { method: 'GET', path: '/ping' }, access: 'public', exec: (http, _input: void) => http.call() },
});

export async function eachShapeOfInputIsCalledAsItDeclares(): Promise<void> {
  await customer.performs(listOrders);
  // @ts-expect-error — a use case without input is called without one.
  await customer.performs(listOrders, {});

  // @ts-expect-error — an input whose keys are all optional is still given.
  await customer.performs(listPage);
  await customer.performs(listPage, {});
  await customer.performs(listPage, { page: 2 });

  // @ts-expect-error — an unknown input is still given.
  await customer.performs(anything);
  await customer.performs(anything, 42);

  // @ts-expect-error — an input typed any is still given.
  await customer.performs(untyped);
  await customer.performs(untyped, { whatever: true });

  await customer.performs(pay, { card: '4242' });
  // @ts-expect-error — a key of none of the members of the union.
  await customer.performs(pay, { cash: 10 });

  // @ts-expect-error — an input that may be undefined is still given.
  await customer.performs(maybeFiltered);
  await customer.performs(maybeFiltered, undefined);

  // @ts-expect-error — an optional input is still given.
  await customer.performs(optionallyFiltered);
  await customer.performs(optionallyFiltered, { status: 'paid' });

  await customer.performs(saidVoid);
}

UseCases.create({
  description: 'Read an order',
  // @ts-expect-error — an input destructured without its type is implicitly any.
  http: { route: { method: 'GET', path: '/orders/:id' }, access: 'authenticated', exec: (http, { id }) => http.call({ params: { id } }) },
});

const orderConfirmed = Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderConfirmed', key: (payload) => payload.orderId });
const placeOrderOrAnnounced = UseCases.create({
  description: 'Place an order',
  http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }) },
  message: orderConfirmed,
});

const placeOrderTwoWays = UseCases.create({
  description: 'Place an order',
  http: {
    current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }) },
    legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call<{ id: string }>({ body: { sku, quantity } }) },
    ping: { route: { method: 'GET', path: '/api/orders/ping' }, access: 'public', exec: (http) => http.call() },
  },
});

export async function theInputPassesThroughEveryWayOfDeclaring(): Promise<void> {
  await visitor.performs(placeOrderOrAnnounced, { sku: 'mug' });
  // @ts-expect-error — a key missing, through a use case a message also triggers.
  await visitor.performs(placeOrderOrAnnounced, {});

  await visitor.performs(placeOrderTwoWays.by('current'), { sku: 'mug' });
  await customer.performs(placeOrderTwoWays.by('legacy'), { sku: 'mug', quantity: 2 });
  await customer.performs(placeOrderTwoWays.by('ping'));
  // @ts-expect-error — each trigger takes its own input.
  await customer.performs(placeOrderTwoWays.by('current'), { sku: 'mug', quantity: 2 });
  // @ts-expect-error — a use case of several triggers is played through one of them.
  await customer.performs(placeOrderTwoWays, { sku: 'mug' });
}

const openCart = UseCases.create({
  description: 'Open the cart',
  ui: { access: 'authenticated', exec: async (actor, { coupon }: { coupon: string }) => actor.name + coupon },
});
const browseCatalog = UseCases.create({
  description: 'Browse the catalog',
  ui: { access: 'public', exec: async (actor) => actor.name },
});
const addToCart = UseCases.create({
  description: 'Add a product to the cart',
  ui: {
    fromCatalog: { access: 'public', exec: async (actor, { name }: { name: string }) => actor.name + name },
    fromProduct: { access: 'public', exec: async (actor) => actor.name },
  },
});

export async function anyActorTriesAUseCaseOfTheScreen(): Promise<void> {
  await customer.performs(openCart, { coupon: 'WELCOME' });
  await visitor.performs(openCart, { coupon: 'WELCOME' });
  // @ts-expect-error — a key missing, through an entry of the screen.
  await customer.performs(openCart, {});
  await visitor.performs(browseCatalog);
  await visitor.performs(addToCart.by('fromCatalog'), { name: 'Mug' });
  await customer.performs(addToCart.by('fromProduct'));
  // @ts-expect-error — each way of the screen takes its own input.
  await customer.performs(addToCart.by('fromProduct'), { name: 'Mug' });
}

UseCases.create({
  description: 'Open the cart',
  // @ts-expect-error — the exec of the screen receives the actor who makes its gestures, whoever plays it: never a type of its own.
  ui: { access: 'authenticated', exec: async (shopper: Customer) => shopper.email },
});

const notifyOrderConfirmed = UseCases.create({ description: 'Tell the customer their order is confirmed', message: orderConfirmed });

export async function aUseCaseOnlyAMessageTriggersIsPerformedByNoActor(): Promise<void> {
  // @ts-expect-error — only a message triggers it.
  await customer.performs(notifyOrderConfirmed);
  // @ts-expect-error — no actor performed it: its result is of no type an assertion could read.
  const status: number = customer.resultOf(notifyOrderConfirmed);
  void status;
}

export function anActorActsThroughItsOwnMethods(): void {
  const { performs, resultOf } = customer;
  // @ts-expect-error — performs taken off its actor has no one to act.
  void performs(listOrders);
  // @ts-expect-error — resultOf taken off its actor has no one to ask.
  resultOf(listOrders);
}

export function whatAnActorPerformedKeepsItsType(): void {
  const body: { id: string }[] = customer.resultOf(listOrders).body;
  const byVisitor: { id: string }[] = visitor.resultOf(listOrders).body;
  const response: HttpResponse<{ id: string }> = customer.resultOf(placeOrderTwoWays.by('legacy'));
  const status: number = customer.resultOf(placeOrderTwoWays).status;
  const cart: string = customer.resultOf(openCart);
  const added: string = visitor.resultOf(addToCart);
  void [body, byVisitor, response, status, cart, added];

  // @ts-expect-error — the body is typed by the call of the exec.
  const wrong: number = customer.resultOf(listOrders).body;
  void wrong;
}

const placeOrderTwoWaysOrAnnounced = UseCases.create({
  description: 'Place an order',
  http: {
    current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call<{ id: string }>({ body: { sku } }) },
    ping: { route: { method: 'GET', path: '/orders/ping' }, access: 'public', exec: (http) => http.call<{ id: string }>() },
  },
  message: orderConfirmed,
});

export function whatAnActorPerformedThroughTriggersAMessageAlsoTriggersKeepsItsType(): void {
  const status: number = customer.resultOf(placeOrderTwoWaysOrAnnounced).status;
  const id: string = customer.resultOf(placeOrderTwoWaysOrAnnounced.by('current')).body.id;
  void [status, id];
}

export async function aUseCaseWhoseInputIsForgottenIsNotPerformed(stored: UseCase): Promise<void> {
  // @ts-expect-error — held without its input, a use case cannot be told from one that takes none.
  await customer.performs(stored);
}

export async function aHelperPassesTheInputOfAnyUseCase<I>(useCase: UseCase<I, unknown>, ...input: InputOf<I>): Promise<void> {
  await customer.performs(useCase, ...input);
}

export function aHelperReadsTheResultOfAnyUseCase<I, R>(useCase: UseCase<I, R>): R {
  return customer.resultOf(useCase);
}

const notWrittenYet = UseCases.create({
  description: 'Export the orders',
  ui: {
    access: 'authenticated',
    exec: async () => {
      throw new Error('to write');
    },
  },
});

export function aUseCaseWhoseExecOnlyThrowsIsStillAskedOfItsActor(): void {
  customer.resultOf(notWrittenYet);
}

export function aThenResultReadsTheResultOfTheUseCaseItNames(): void {
  Then.Result('{actor} is shown the order {id:string}').of(listOrders, (result, { id }) => result.body.should.contain({ id }));
  Then.Result('{actor} is answered {status:int}').of(placeOrderTwoWays, (result, { status }) => result.should.match({ status }));
  Then.Result('{actor} is answered {status:int}').of([listOrders, placeOrderTwoWays], (result, { status }) => result.should.match({ status }));
  Then.Result('{actor} is given the cart {cart:string}').of(openCart, (result, { cart }) => result.should.equal(cart));
  Then.Result('{actor} is given a cart of the shop').of(openCart, (result) => result.should.match(/^cart-/));
  Then.Result('{actor} is given a named cart').of(addToCart, (result) => result.should.satisfy((cart) => void cart.length));
  Then.Result('{actor} is shown the orders').of(listOrders, (result) => result.body.should.haveCount(2)).forLegacyScenarios(() => undefined);

  // @ts-expect-error — the result is read by .of, a callback of its own would read none.
  Then.Result('{actor} is shown the orders', () => undefined);
  // @ts-expect-error — the body is a list of orders, which has no total.
  Then.Result('{actor} is shown the orders').of(listOrders, (result) => result.body.should.contain({ total: 3 }));
  // @ts-expect-error — a text is no object: its fields are not what match reads.
  Then.Result('{actor} is given the cart').of(openCart, (result) => result.should.match({ id: 'cart-1' }));
  // @ts-expect-error — a result that is a text carries no body.
  Then.Result('{actor} is given the cart').of(openCart, (result) => result.body);
  // @ts-expect-error — only a message triggers it: no actor has a result of it.
  Then.Result('{actor} is told the order is confirmed').of(notifyOrderConfirmed, (result) => result.should.match({}));
  // @ts-expect-error — a system is no use case.
  Then.Result('{actor} is shown the orders').of({ name: 'orders' }, () => undefined);
}

export function aThenHttpStatusTakesItsPhraseAlone(): void {
  Then.HttpStatus('{actor} receives {status:int}');
  Then.HttpStatus('the response status is {status:int}');
}
