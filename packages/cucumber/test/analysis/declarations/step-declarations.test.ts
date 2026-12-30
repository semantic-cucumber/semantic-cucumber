import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readDeclarations, readStubHelpers } from '../../../src/analysis/declarations/step-declarations';

let root: string;

function readSteps(source: string) {
  const file = path.join(root, 'steps.ts');
  fs.writeFileSync(file, source);
  return readDeclarations(file, root);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-decl-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('readDeclarations', () => {
  it('reads the three keywords', () => {
    const found = readSteps(`
Given('an order exists', () => {});
When('the user deletes it', () => {});
Then('it is gone', () => {});
`);

    expect(found.map((d) => d.role)).toEqual(['context', 'action', 'outcome']);
    expect(found.map((d) => d.source)).toEqual(['an order exists', 'the user deletes it', 'it is gone']);
  });

  it.each([
    ['a name', 'Given<MyWorld>'],
    ['several, over lines', 'Given<\n  MyWorld,\n  string\n>'],
    ['nested ones and an arrow', 'Given<World<Map<string, () => void>>>'],
    ['a chevron in single quotes', "Given<{ operator: '>' }>"],
    ['a chevron in double quotes', 'Given<{ operator: "<" }>'],
    ['a chevron after an escaped quote', "Given<'it\\'s >'>"],
    ['a chevron in a template', 'Given<`>${string}`>'],
    ['an apostrophe in a template', "Given<`l'${string}`>"],
    ['an apostrophe in a comment', "Given<{\n  sku: string; // the customer's\n  operator: '>';\n}>"],
  ])('reads a step written with type arguments: %s', (_, opening) => {
    const found = readSteps(`${opening}('an order exists', function () {});\nThen('it is gone', () => {});\n`);

    expect(found.map((d) => d.source)).toEqual(['an order exists', 'it is gone']);
  });

  it.each([
    ['closed quotes', "'a' | ".repeat(20_000)],
    ['an apostrophe on each line', "// the customer's\n".repeat(5_000)],
  ])('gives up at once on type arguments never closed that hold %s', (_, inside) => {
    const started = performance.now();

    expect(readSteps(`Given<${inside}`)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('reads a Given.BrowserIs as a semantic set-up that observes no system, whether its conditions are written or computed', () => {
    const found = readSteps(`
Given.BrowserIs('the browser is offline', { online: false });
Given.BrowserIs('it is {time:string}', ({ time }) => ({ clock: time }));
`);

    expect(found.map(({ role, operation, observes }) => ({ role, operation, observes }))).toEqual([
      { role: 'context', operation: 'BrowserIs', observes: undefined },
      { role: 'context', operation: 'BrowserIs', observes: undefined },
    ]);
  });

  it('reads the labels of the ways chained to an ActorPerforms', () => {
    const [declaration] = readSteps(`
When.ActorPerforms('the {actor} opens the board', 'the direct URL', (actor) => actor.navigate('/tasks'))
  .via('the Tâches tab', (actor) => actor.choose(Layout.tabs, 'Tâches'))
  .via("the home link", (actor) => actor.click(Home.link));
`);

    expect(declaration?.defaultWay).toBe('the direct URL');
    expect(declaration?.ways).toEqual(['the Tâches tab', 'the home link']);
  });

  it('reads a label containing an apostrophe, double-quoted or escaped', () => {
    const [declaration] = readSteps(`
When.ActorPerforms('the member opens the board', "l'adresse", (actor) => actor.navigate('/tasks'))
  .via('l\\'onglet Tâches', (actor) => actor.click(x));
`);

    expect(declaration?.defaultWay).toBe("l'adresse");
    expect(declaration?.ways).toEqual(["l'onglet Tâches"]);
  });

  it('does not lend a declaration the ways of the next one', () => {
    const found = readSteps(`
When.ActorPerforms('the {actor} opens the board', (actor) => actor.navigate('/tasks'));
When.ActorPerforms('the {actor} opens the list', 'the URL', (actor) => actor.navigate('/list')).via('the tab', (actor) => actor.click(x));
`);

    expect(found.map((d) => d.ways)).toEqual([undefined, ['the tab']]);
  });

  it('returns the line of each declaration', () => {
    const found = readSteps(`// en-tête\n\nGiven('an order exists', () => {});\n`);

    expect(found[0]?.line).toBe(3);
  });

  // A discoverable facade has two dots (`Then.UI.RouteIs`); the regex used to stop at `.RouteIs`.
  it('reads a two-dot declaration (Then.UI.RouteIs)', () => {
    const found = readSteps(`
Then.UI.RouteIs('the user is redirected to {string}');
`);

    expect(found).toHaveLength(1);
    expect(found[0]?.role).toBe('outcome');
    expect(found[0]?.source).toBe('the user is redirected to {string}');
  });

  it('reads Then.UI.RouteIs as the fact it registers, a semantic phrase', () => {
    const found = readSteps(`
Then.UI.RouteIs('the customer is denied access', ForbiddenPage, within('5s'));
`);

    expect(found[0]?.operation).toBe('Fact');
  });

  // runtime/front/ui.ts: RouteIs registers `Then.Fact(pattern).holdsIn(Browser.route, …)`, whatever its form.
  it.each([
    ['a typed page and a budget', `Then.UI.RouteIs('the customer is denied access', ForbiddenPage, within('5s'));`],
    ['a typed page alone', `Then.UI.RouteIs('the customer is denied access', ForbiddenPage);`],
    ['the route in the phrase and a budget', `Then.UI.RouteIs('the customer lands on {string}', within('5s'));`],
    ['the route in the phrase and a budget held in a constant', `Then.UI.RouteIs('the customer lands on {string}', RENDER);`],
    ['the route in the phrase alone', `Then.UI.RouteIs('the customer lands on {string}');`],
  ])('reads Then.UI.RouteIs with %s as a check of the route of the browser, as the fact it registers', (_form, source) => {
    const found = readSteps(source);

    expect(found[0]?.checks).toEqual([{ verb: 'holdsIn', observes: 'Browser.route' }]);
    expect(found[0]).not.toHaveProperty('observes');
  });

  it('reads Then.UI.AccessDenied as a semantic phrase, whichever form follows it', () => {
    const found = readSteps(`
Then.UI.AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);
Then.UI.AccessDenied('the visitor is sent to sign in').notifiedBy(LoginPage);
`);

    expect(found.map((declaration) => [declaration.source, declaration.role, declaration.operation])).toEqual([
      ['the visitor cannot check out', 'outcome', 'Result'],
      ['the visitor is sent to sign in', 'outcome', 'Result'],
    ]);
    expect(found.every((declaration) => declaration.expectsRefusal === true)).toBe(true);
  });

  // runtime/front/access-denied-step.ts: Then.UI.BusinessRefusal(…).notifiedBy(element) registers `Then.Fact(pattern).shown(element, …)`.
  it('reads Then.UI.BusinessRefusal as a fact that declares a business refusal and checks what its element shows', () => {
    const file = path.join(root, 'steps.ts');
    fs.writeFileSync(file, `Then.UI.BusinessRefusal('the cancellation is refused').notifiedBy(Layout.toasts);`);

    const [found] = readDeclarations(file, root, new Map(), undefined, new Set(['OrderPage']));

    expect([found?.source, found?.role, found?.operation, found?.businessRefusal]).toEqual(['the cancellation is refused', 'outcome', 'Fact', true]);
    expect(found?.checks).toEqual([{ verb: 'shown', observes: 'Layout.toasts' }]);
    expect(found).not.toHaveProperty('expectsRefusal');
  });

  // runtime/front/access-denied-step.ts: notifiedBy(page) registers `Then.Fact(pattern).holdsIn(Browser.route, …)`.
  it.each([
    ['alone', `Then.UI.AccessDenied('the customer is refused catalog management').notifiedBy(ForbiddenPage);`],
    ['and a budget', `Then.UI.AccessDenied('the customer is refused catalog management').notifiedBy(ForbiddenPage, within('5s'));`],
  ])('reads Then.UI.AccessDenied notified by a declared page %s as a check of the route of the browser', (_form, source) => {
    const file = path.join(root, 'steps.ts');
    fs.writeFileSync(file, source);

    const found = readDeclarations(file, root, new Map(), undefined, new Set(['ForbiddenPage']));

    expect(found[0]?.checks).toEqual([{ verb: 'holdsIn', observes: 'Browser.route' }]);
  });

  // runtime/front/access-denied-step.ts: notifiedBy(element) registers `Then.Fact(pattern).shown(element, …)`.
  it.each([
    ['alone', `Then.UI.AccessDenied('the sign-in is refused').notifiedBy(LoginPage.error);`],
    ['and a budget', `Then.UI.AccessDenied('the sign-in is refused').notifiedBy(LoginPage.error, within('5s'));`],
  ])('reads Then.UI.AccessDenied notified by an element %s as a check of what that element shows', (_form, source) => {
    const file = path.join(root, 'steps.ts');
    fs.writeFileSync(file, source);

    const found = readDeclarations(file, root, new Map(), undefined, new Set(['LoginPage', 'ForbiddenPage']));

    expect(found[0]?.checks).toEqual([{ verb: 'shown', observes: 'LoginPage.error' }]);
  });

  // A page under another name, or held in a variable, would be read as an element the run never reads.
  it('reads nothing of a Then.UI.AccessDenied notified by a bare name no declared page bears', () => {
    const file = path.join(root, 'steps.ts');
    fs.writeFileSync(file, `Then.UI.AccessDenied('the customer is refused catalog management').notifiedBy(denied);`);

    const found = readDeclarations(file, root, new Map(), undefined, new Set(['ForbiddenPage']));

    expect(found[0]).not.toHaveProperty('checks');
  });

  // A page read as the member of an object is named by its last segment, as analysis/checks/refusal-by-route.ts names it.
  it('reads Then.UI.AccessDenied notified by a declared page held in an object as a check of the route of the browser', () => {
    const file = path.join(root, 'steps.ts');
    fs.writeFileSync(file, `Then.UI.AccessDenied('the customer is refused catalog management').notifiedBy(shopPages.ForbiddenPage);`);

    const found = readDeclarations(file, root, new Map(), undefined, new Set(['ForbiddenPage']));

    expect(found[0]?.checks).toEqual([{ verb: 'holdsIn', observes: 'Browser.route' }]);
  });

  it('reads the event a When.MessageReceived publishes', () => {
    const found = readSteps(`
When.MessageReceived('a carrier is assigned', (incoming, data) =>
  incoming.deliver(carrierAssigned, data));
`);
    expect(found[0]?.operation).toBe('MessageReceived');
    expect(found[0]?.receives).toBe('carrierAssigned');
  });

  it('reads a published event only for MessageReceived', () => {
    const found = readSteps(`When('the user acts', () => incoming.deliver(somethingElse, x));`);
    expect(found[0]?.receives).toBeUndefined();
  });

  // An absence assertion observes a system to see it does not move: the opposite of a write.
  it.each([
    ["Then.SideEffect('the dialog is closed', TasksPage.newTaskDialog, within('5s'), (rows) => rows.should.beEmpty());", 'TasksPage.newTaskDialog'],
    ["Then.SideEffect('the dialog is closed', TasksPage.newTaskDialog, (rows) => rows.should.beEmpty());", 'TasksPage.newTaskDialog'],
  ])('marks an absence in all its forms — %s', (source, observed) => {
    expect(readSteps(source)[0]).toMatchObject({ observes: observed, absent: true });
  });

  it('no longer reads a none() marker, retired', () => {
    expect(readSteps(`Then.SideEffect('no mail is sent', mailbox, Asserts.none());`)[0]?.absent).toBeUndefined();
  });

  it('does not take Asserts.visible() for an absence', () => {
    expect(readSteps(`Then.SideEffect('the banner is shown', page.banner, within('5s'), Asserts.visible());`)[0]?.absent).toBeUndefined();
  });

  it('does not mark a presence observation as absent', () => {
    const found = readSteps(`Then.SideEffect('a mail is sent', mailbox, (sent) => sent);`);

    expect(found[0]?.observes).toBe('mailbox');
    expect(found[0]?.absent).toBeUndefined();
  });

  it.each([
    ["Then.SideEffect('no mail about it', mailbox, throughout('3s', '500ms'), (delta: CompositeDelta, { orderId }) =>\n  mailsAbout(delta, orderId).should.beEmpty(),\n);"],
    ["Then.SideEffect('no mail about it', mailbox, (delta) => { return delta.entries.should.beEmpty(); });"],
  ])('marks an absence asserted as the whole result of a callback: %s', (source) => {
    expect(readSteps(source)[0]).toMatchObject({ observes: 'mailbox', absent: true });
  });

  it('keeps a callback that asserts something before an absence an assertion of presence', () => {
    const found = readSteps(`Then.SideEffect('one mail only', mailbox, (delta) => { delta.entries.should.haveCount(1); return delta.bounced.should.beEmpty(); });`);

    expect(found[0]?.absent).toBeUndefined();
  });

  it('recognises an absence even on a dotted target', () => {
    const found = readSteps(`Then.SideEffect('no order cancelled', ordersApi.cancelOrder, (calls) => calls.should.beEmpty());`);

    expect(found[0]).toMatchObject({ observes: 'ordersApi.cancelOrder', absent: true });
  });

  // The mocked dependencies tell, per action, what is tested in failure and what is not.
  it('reads mocked dependencies, succeedsWith as no failure and the failure modes as failing', () => {
    const found = readSteps(`
Given.Fact('the parcel is found', carrier.findParcel, () =>
  carrier.findParcel.succeedsWith(200, { results: [] }));
Given(/^orders is down$/, () =>
  ordersApi.readOrder.unavailable());
`);
    expect(found[0]?.deps).toEqual([{ op: 'carrier.findParcel', failing: false, answered: true }]);
    expect(found[1]?.deps).toEqual([{ op: 'ordersApi.readOrder', failing: true }]);
  });

  it.each([
    ['ordersApi.readOrder.unknownResource({ orderId: orderId })', false],
    ['ordersApi.readOrder.failsWith(409)', false],
    ['ordersApi.readOrder.failsWith({ orderId: orderId }, 404, { error: "no order" })', false],
    ['ordersApi.readOrder.failsWith(503)', true],
    ['ordersApi.readOrder.failsWith(status)', true],
    ['ordersApi.readOrder.fails()', true],
  ])('takes a business answer of a partner for no failure, only its unavailability: %s', (stub, failing) => {
    const found = readSteps(`Given(/^orders answers$/, (orderId) => ${stub});`);
    expect(found[0]?.deps).toEqual([{ op: 'ordersApi.readOrder', failing, ...(failing ? {} : { answered: true }) }]);
  });

  it('marks no answer on a stub that returns nothing to read', () => {
    const found = readSteps(`Given('inventory can release the stock', () => inventory.releaseStock.succeedsWith(200));`);
    expect(found[0]?.deps).toEqual([{ op: 'inventory.releaseStock', failing: false }]);
  });

  // A typed stub may ask for an argument where the route answers no body: `undefined` written there is still no answer.
  it.each(['undefined', 'null', 'void 0', ' undefined '])('marks no answer on a stub told to succeed with %s', (nothing) => {
    const found = readSteps(`Given('customers accepts to close the account', () => customers.closeAccount.succeedsWith(200, ${nothing}));`);
    expect(found[0]?.deps).toEqual([{ op: 'customers.closeAccount', failing: false }]);
  });

  it('marks an answer on a stub that succeeds with a body, one named after nothing included', () => {
    const found = readSteps(`Given('customers answers', () => customers.readProfile.succeedsWith(200, undefinedProfile));`);
    expect(found[0]?.deps).toEqual([{ op: 'customers.readProfile', failing: false, answered: true }]);
  });

  it('keeps the stubs of a former body apart from those of the semantic one', () => {
    const [declaration] = readSteps(`
Given.Fact('the parcel is found', carrier.findParcel, () => carrier.findParcel.succeedsWith(200, {}))
  .forLegacyScenarios(async () => { ordersApi.readOrder.unavailable(); });
`);
    expect(declaration?.deps).toEqual([{ op: 'carrier.findParcel', failing: false, answered: true }]);
    expect(declaration?.legacy).toEqual({ deps: [{ op: 'ordersApi.readOrder', failing: true }] });
  });

  it('marks no former body on a declaration that chains none', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('the {customer} email is unconfirmed', ['restricted']);`);
    expect(declaration).not.toHaveProperty('legacy');
  });

  it('attaches no dependency to a step that mocks none', () => {
    const found = readSteps(`Given('an order exists', () => {});`);
    expect(found[0]?.deps).toBeUndefined();
  });

  // The operation heads the chain and the terminal verb ends it: dependency and mode are still read.
  it('reads a dependency mocked through whenBody (fluent form)', () => {
    const found = readSteps(
      `Given.Fact('x', shippingApi.searchShipments, (id) =>
         shippingApi.searchShipments.whenBody.equals({ orderId: id }).succeedsWith(200, { shipments: [] }));`,
    );
    expect(found[0]?.deps).toEqual([{ op: 'shippingApi.searchShipments', failing: false, answered: true }]);
  });

  // 065: a fact's callback receives its system first; a stub set through it is the system's.
  it('reads a stub set through the system parameter under the system it stands for', () => {
    const found = readSteps(
      `Given.Fact('order {orderId:string}', orders.readOrder, (readOrder, { orderId }) => readOrder.succeedsWith(200, { orderId }));
       Given.Fact('down', orders.readOrder, within('2s'), async function (this: World, order) { order.unavailable(); });
       Given.ResourceInScope('orders of another account', 'another account').applyIn(orderDb, (db, { table }) => db.insert(table));
       Given.Fact('a closed session')
         .applyIn(sessionsDb, (db, { id }) => db.seed(id))
         .applyIn(ordersApi, (orders) => orders.readOrder.fails());`,
    );

    expect(found[0]?.deps).toEqual([{ op: 'orders.readOrder', failing: false, answered: true }]);
    expect(found[1]?.deps).toEqual([{ op: 'orders.readOrder', failing: true }]);
    expect(found[2]?.deps).toBeUndefined();
    expect(found[3]?.deps).toEqual([{ op: 'ordersApi.readOrder', failing: true }]);
  });

  it.each(['204', 'status', 'Number(code)', 'code as number', 'statusOf(a, b)', '204,\n'])('marks no answer on a status alone, written %s', (status) => {
    const found = readSteps(`Given('inventory can release the stock', () => inventory.releaseStock.succeedsWith(${status}));`);
    expect(found[0]?.deps).toEqual([{ op: 'inventory.releaseStock', failing: false }]);
  });

  it.each(['{ id }', "'a, b)'", '[1, 2]', '(prev) => prev'])('marks an answer on a body written %s', (body) => {
    const found = readSteps(`Given('inventory can release the stock', () => inventory.releaseStock.succeedsWith(Number(code), ${body}));`);
    expect(found[0]?.deps).toEqual([{ op: 'inventory.releaseStock', failing: false, answered: true }]);
  });

  // The params a stub answers for choose its requests, as whenBody does: the dependency and its mode stay those of the verb.
  it.each([
    ['ordersApi.readOrder.whenParams({ orderId }).succeedsWith(200, { id: orderId })', { failing: false, answered: true }],
    ['ordersApi.readOrder.whenParams({ orderId }).succeedsWith(200)', { failing: false }],
    ['ordersApi.readOrder.whenParams({ orderId }).merges(200, { total: 3 })', { failing: false, answered: true }],
    ["ordersApi.readOrder.whenParams({ orderId }).succeedsWithFile(200, 'fixtures/order.json')", { failing: false, answered: true }],
    ['ordersApi.readOrder.whenParams({ orderId }).unknownResource()', { failing: false, answered: true }],
    ['ordersApi.readOrder.whenParams({ orderId }).failsWith(404, { error: "no order" })', { failing: false, answered: true }],
    ['ordersApi.readOrder.whenParams({ orderId }).failsWith(503)', { failing: true }],
    ['ordersApi.readOrder.whenParams({ orderId }).unavailable()', { failing: true }],
  ])('reads a dependency mocked for some params as the verb that answers them: %s', (stub, mode) => {
    const found = readSteps(`Given(/^orders answers$/, (orderId) => ${stub});`);
    expect(found[0]?.deps).toEqual([{ op: 'ordersApi.readOrder', ...mode }]);
  });

  it('reads params written over several lines, through the system a fact receives', () => {
    const found = readSteps(
      `Given.Fact('order {orderId:string}', orders.readOrder, (readOrder, { orderId }) =>
         readOrder
           .whenParams({
             orderId: orderId.trim(),
           })
           .unavailable());`,
    );
    expect(found[0]?.deps).toEqual([{ op: 'orders.readOrder', failing: true }]);
  });

  // A touch merged onto the placed answer is a stub that answers, read like `succeedsWith`.
  it('reads a dependency answered by merges, directly or after whenBody', () => {
    const found = readSteps(
      `Given.Fact('a premium customer').applyIn(identity.me, (me) => me.merges(200, { roles: ['premium'] }));
       Given.Fact('x', () => identity.me.whenBody.equals({ token: 't' }).merges(200, { country: 'ES' }));`,
    );

    expect(found[0]?.deps).toEqual([{ op: 'identity.me', failing: false, answered: true }]);
    expect(found[1]?.deps).toEqual([{ op: 'identity.me', failing: false, answered: true }]);
  });

  // A file is an answer the application reads, as a body is.
  it('reads a dependency answered by a file, directly or after whenBody', () => {
    const found = readSteps(
      `Given.Fact('the thumbnails can be shown').applyIn(photos.thumbnail, (thumbnail) => thumbnail.succeedsWithFile(200, 'fixtures/beach.jpg'));
       Given.Fact('x', () => photos.thumbnail.whenBody.equals({ size: 's' }).succeedsWithFile(200, 'fixtures/beach.jpg'));`,
    );

    expect(found[0]?.deps).toEqual([{ op: 'photos.thumbnail', failing: false, answered: true }]);
    expect(found[1]?.deps).toEqual([{ op: 'photos.thumbnail', failing: false, answered: true }]);
  });

  // A whole external API down is a failing dependency of the system, read like a mailbox's `fails()`.
  it('reads an outage of a whole system set through its parameter', () => {
    const found = readSteps(
      `Given.Fact('inventory is down').applyIn(inventory, (api) => api.unavailable());
       Given.Fact('inventory fails').applyIn(inventory, (api) => api.failsWith(500, { error: 'boom' }));`,
    );

    expect(found[0]?.deps).toEqual([{ op: 'inventory', failing: true }]);
    expect(found[1]?.deps).toEqual([{ op: 'inventory', failing: true }]);
  });

  // A naive reading ended the expression at the first escaped slash, hiding most of the steps of a suite.
  it('reads a regular expression containing escaped slashes', () => {
    const found = readSteps(`Given(/^a merchandiser calls GET \\/v1\\/order\\/(.*)$/, () => {});`);

    expect(found).toHaveLength(1);
    expect(found[0]?.source).toBe('/^a merchandiser calls GET \\/v1\\/order\\/(.*)$/');
    expect((found[0]?.pattern as RegExp).test('a merchandiser calls GET /v1/order/o-1')).toBe(true);
  });

  it('reads a regular expression containing a character class', () => {
    const found = readSteps(`Then(/^a notification exists for "([^"]*)"$/, () => {});`);

    expect((found[0]?.pattern as RegExp).test('a notification exists for "abc"')).toBe(true);
  });

  it('keeps the flags', () => {
    const found = readSteps(`Given(/^an order$/i, () => {});`);

    expect((found[0]?.pattern as RegExp).flags).toBe('i');
  });

  it('reads the steps above a template that holds a comment on a line of its own', () => {
    const found = readSteps(`
Given('a cart', () => {});
const ORDERS = \`
/* the orders of a cart */
SELECT * FROM orders
\`;
Then('an order', () => {});
`);

    expect(found.map((step) => step.source)).toEqual(['a cart', 'an order']);
  });

  it('reads a declaration whose expression is on the next line', () => {
    const found = readSteps(`
Given(
  /^the following checkouts exist for (the customer's|another) account$/,
  async () => {},
);
`);

    expect(found).toHaveLength(1);
    expect(found[0]?.role).toBe('context');
  });

  it('recognises enriched definitions, which follow the same form', () => {
    const found = readSteps(`Given.Actor('{actor} is a customer', Customer, () => {});`);

    expect(found[0]).toMatchObject({ role: 'context', source: '{actor} is a customer' });
  });

  it('accepts the three ways of writing a string', () => {
    const found = readSteps(`
Given('simple', () => {});
When("double", () => {});
Then(\`gabarit\`, () => {});
`);

    expect(found.map((d) => d.source)).toEqual(['simple', 'double', 'gabarit']);
  });

  it('ignores a mention outside a declaration position', () => {
    expect(readSteps(`// Given('an order exists') est déclarée ailleurs\nconst Given2 = 1;\n`)).toEqual([]);
  });

  it('ignores a call whose first argument is not an expression', () => {
    expect(readSteps(`Given(pattern, () => {});`)).toEqual([]);
  });
});

describe('readStubHelpers', () => {
  it('reads the operation a method mocks in its body', () => {
    const helpers = readStubHelpers([
      `class Orders { async hasLines(oid, lines) { await ordersApi.readOrderLines.whenParams({ id: oid }).succeedsWith(200, lines); } }`,
    ]);
    expect(helpers.get('hasLines')?.[0]?.ops).toEqual(new Map([['ordersApi.readOrderLines', { failing: false, answered: true }]]));
  });

  it('follows a helper that delegates to another helper', () => {
    const helpers = readStubHelpers([
      `const stubOrder = (oid) => { ordersApi.readOrder.succeedsWith(200, { id: oid }); };
       function seed(oid) { stubOrder(oid); }`,
    ]);
    expect(helpers.get('seed')?.[0]?.ops).toEqual(new Map([['ordersApi.readOrder', { failing: false, answered: true }]]));
  });

  it('reads the operation a method mocks for some params', () => {
    const helpers = readStubHelpers([
      `class Orders { async isDown(oid) { await ordersApi.readOrderLines.whenParams({ id: oid }).unavailable(); } }`,
    ]);
    expect(helpers.get('isDown')?.[0]?.ops).toEqual(new Map([['ordersApi.readOrderLines', { failing: true, answered: false }]]));
  });

  it('ignores a function that mocks nothing', () => {
    const helpers = readStubHelpers([`function rowsOf(table) { return table.rows(); }`]);
    expect(helpers.has('rowsOf')).toBe(false);
  });
});

describe('readDeclarations — dependencies through a helper', () => {
  it('extends a helper call to the operations it mocks', () => {
    const helpers = readStubHelpers([
      `class Orders { async hasLines(oid, lines) { await ordersApi.readOrderLines.whenParams({ id: oid }).succeedsWith(200, lines); } }`,
    ]);
    const file = path.join(root, 'via-helper.ts');
    fs.writeFileSync(file, `Given('the order has lines', (t) => orders.hasLines('s1', t));`);
    const found = readDeclarations(file, root, helpers);
    expect(found[0]?.deps).toEqual([{ op: 'ordersApi.readOrderLines', failing: false, answered: true }]);
  });
});

// A helper that receives what it mocks: the system or the operation is the one its call passes, never the name of its
// parameter, which no system bears.
describe('readDeclarations — dependencies through a helper that receives what it mocks', () => {
  const HELPERS = `
    function serveProduct(api, sku) { api.readProduct.succeedsWith(200, { sku }); }
    function serveTyped(api: typeof catalog, sku: string = 'mug') { api.readProduct.unavailable(); }
    function servePriced(sku, api) { api.readPrice.succeedsWith(200, { sku, price: 12 }); }
    function serveListed(listProducts) { listProducts.succeedsWith(200, []); }
    function serveBoth(api) { serveProduct(api, 'mug'); ordersApi.readOrder.succeedsWith(200, { id: 'o-1' }); }
    function serveDestructured({ readProduct }, sku) { readProduct.succeedsWith(200, { sku }); }
  `;
  const depsOf = (step: string) => {
    const file = path.join(root, 'through-parameters.ts');
    fs.writeFileSync(file, step);
    return readDeclarations(file, root, readStubHelpers([HELPERS])).map((found) => ({ deps: found.deps ?? [], unread: found.unreadHelperMocks ?? [] }));
  };

  it('is the system the call passes to the parameter the helper mocks through', () => {
    expect(depsOf(`Given('the mug is on sale', () => serveProduct(catalog, 'mug'));`)).toEqual([
      { deps: [{ op: 'catalog.readProduct', failing: false, answered: true }], unread: [] },
    ]);
  });

  it('is the system of the phrase, when the step hands its own system on', () => {
    expect(depsOf(`Given.Fact('the product {sku} is on sale', catalog, (shop, { sku }) => serveProduct(shop, sku));`)[0]?.deps).toEqual([
      { op: 'catalog.readProduct', failing: false, answered: true },
    ]);
  });

  it('is the operation the call passes, when the helper mocks the parameter itself', () => {
    expect(depsOf(`Given('nothing is on sale', () => serveListed(catalog.listProducts));`)[0]?.deps).toEqual([
      { op: 'catalog.listProducts', failing: false, answered: true },
    ]);
  });

  it('follows the parameter at its place, typed or with a default, not the first one', () => {
    expect(depsOf(`Given('the mug is priced', () => servePriced('mug', pricing));`)[0]?.deps).toEqual([{ op: 'pricing.readPrice', failing: false, answered: true }]);
    expect(depsOf(`Given('the catalog is down', () => serveTyped(catalog));`)[0]?.deps).toEqual([{ op: 'catalog.readProduct', failing: true }]);
  });

  it('gives each call the system it passes', () => {
    expect(depsOf(`Given('the mug is on sale', () => serveProduct(catalog, 'mug'));\nGiven('the mug is in stock', () => serveProduct(inventory, 'mug'));`).map((found) => found.deps)).toEqual([
      [{ op: 'catalog.readProduct', failing: false, answered: true }],
      [{ op: 'inventory.readProduct', failing: false, answered: true }],
    ]);
  });

  it('follows the parameter through a helper that hands it to another, and keeps what a helper mocks by its own name', () => {
    expect(depsOf(`Given('the mug is ordered', () => serveBoth(catalog));`)[0]?.deps).toEqual([
      { op: 'ordersApi.readOrder', failing: false, answered: true },
      { op: 'catalog.readProduct', failing: false, answered: true },
    ]);
  });

  // Two classes may each have a method of that name: the call does not say which, so each is read with its own parameters.
  it('reads each helper of a shared name with its own parameters, and says nothing one of them cannot follow', () => {
    const helpers = readStubHelpers([`class Prices { serve(catalog) { catalog.readPrice.succeedsWith(200, {}); } }`, `class Products { serve(sku) { catalog.readProduct.succeedsWith(200, { sku }); } }`]);
    const file = path.join(root, 'homonyms.ts');
    fs.writeFileSync(file, `Given('the mug is on sale', () => products.serve('mug'));`);

    expect(readDeclarations(file, root, helpers).map((found) => ({ deps: found.deps, unread: found.unreadHelperMocks }))).toEqual([
      { deps: [{ op: 'catalog.readProduct', failing: false, answered: true }], unread: undefined },
    ]);
  });

  // A system read off the World is no declared system: counted, it would name one after the World.
  it('counts nothing that would not name a system and its operation, as a system read off the World, and says so', () => {
    expect(depsOf(`Given('the mug is on sale', function () { serveProduct(this.catalog, 'mug'); });`)).toEqual([
      { deps: [], unread: [{ helper: 'serveProduct', parameter: 'api', argument: 'this.catalog' }] },
    ]);
  });

  it('says what a helper it calls through another cannot follow', () => {
    const helpers = readStubHelpers([`${HELPERS} function serveAll() { serveProduct(systems.of('catalog'), 'mug'); }`]);
    const file = path.join(root, 'through-another.ts');
    fs.writeFileSync(file, `Given('everything is on sale', () => serveAll());`);

    expect(readDeclarations(file, root, helpers)[0]?.unreadHelperMocks).toEqual([{ helper: 'serveProduct', parameter: 'api', argument: "systems.of('catalog')" }]);
  });

  it('reads helpers that call each other through their parameters, and ends', () => {
    const helpers = readStubHelpers([`function ping(api) { api.readProduct.succeedsWith(200, {}); pong(api); } function pong(api) { api.readPrice.succeedsWith(200, {}); ping(api); }`]);
    const file = path.join(root, 'cycle.ts');
    fs.writeFileSync(file, `Given('the mug is priced', () => ping(catalog));`);

    expect(readDeclarations(file, root, helpers)[0]?.deps?.map((dep) => dep.op).sort()).toEqual(['catalog.readPrice', 'catalog.readProduct']);
  });

  // Each helper calling the next twice, twenty deep: read once each, not once per path.
  it('reads many helpers calling one another at a cost that does not double with each of them', () => {
    const chain = Array.from({ length: 20 }, (_, at) => `function level${at}(api) { level${at + 1}(api); level${at + 1}(api); }`).join('\n');
    const started = Date.now();
    readStubHelpers([`${chain}\nfunction level20(api) { api.readProduct.succeedsWith(200, {}); }`]);

    expect(Date.now() - started).toBeLessThan(1000);
  });

  // Counted under a name no system bears, the mock would invent a dependency; left out, the check says why.
  it('counts nothing the call passes as an expression, nor through a destructured parameter, nor a missing argument, and says so', () => {
    expect(depsOf(`Given('the mug is on sale', () => serveProduct(systems.of('catalog'), 'mug'));`)).toEqual([
      { deps: [], unread: [{ helper: 'serveProduct', parameter: 'api', argument: "systems.of('catalog')" }] },
    ]);
    expect(depsOf(`Given('the mug is on sale', () => serveDestructured(catalog, 'mug'));`)).toEqual([
      { deps: [], unread: [{ helper: 'serveDestructured', parameter: '{ readProduct }', argument: 'catalog' }] },
    ]);
    expect(depsOf(`Given('the mug is on sale', () => serveProduct());`)).toEqual([{ deps: [], unread: [{ helper: 'serveProduct', parameter: 'api' }] }]);
  });
});

describe('readDeclarations — a step ends where its declaration ends', () => {
  const declarationsOf = (source: string) => {
    const file = path.join(root, 'between-steps.ts');
    fs.writeFileSync(file, source);
    return readDeclarations(file, root, readStubHelpers([source])).map((found) => ({ deps: found.deps ?? [], unread: found.unreadHelperMocks ?? [] }));
  };

  it('leaves to no step a typed helper defined between two steps, and follows the call of the step after it', () => {
    expect(
      declarationsOf(`
Then.Result('the service received the field {name:string}').of(uploadFile, (result, { name }) =>
  result.body.fields.should.match({ [name]: 'x' }),
);

function handsTheToken(getToken: typeof catalog.getToken, token: string): void {
  getToken.succeedsWith(200, { access_token: token });
}

Given.Fact('the catalog hands the token {token:string}').applyIn(catalog.getToken, (getToken, { token }) => handsTheToken(getToken, token));
`),
    ).toEqual([
      { deps: [], unread: [] },
      { deps: [{ op: 'catalog.getToken', failing: false, answered: true }], unread: [] },
    ]);
  });

  it('gives the step before an untyped helper defined between two steps no dependency of that helper', () => {
    expect(
      declarationsOf(`
Then.Result('the order is listed').of(listOrders, (result) => result.body.should.haveAtLeast(1));

function serveProduct(api, sku) {
  api.readProduct.succeedsWith(200, { sku });
}

Given.Fact('the product {sku} is served').applyIn(catalog, (shop, { sku }) => serveProduct(shop, sku));
`),
    ).toEqual([
      { deps: [], unread: [] },
      { deps: [{ op: 'catalog.readProduct', failing: false, answered: true }], unread: [] },
    ]);
  });

  it('gives the step before a helper defined after it none of the real operations that helper mocks', () => {
    expect(
      declarationsOf(`
function serveProduct(api, sku) { api.readProduct.succeedsWith(200, { sku }); }

Then.Result('the order is listed').of(listOrders, (result) => result.body.should.haveAtLeast(1));

function serveDefaultProduct() { serveProduct(catalog, 'mug'); }
`),
    ).toEqual([{ deps: [], unread: [] }]);
  });

  it('gives a When none of the actions a function written after it performs', () => {
    const file = path.join(root, 'performs-after.ts');
    fs.writeFileSync(file, `When.ActorPerforms('{actor} checks out', ({ actor }) => checkoutThrough(actor));\n\nfunction checkoutThrough(actor) { return actor.performs(placeOrder, {}); }\n`);

    expect(readDeclarations(file, root)[0]?.performs).toBeUndefined();
  });
});

describe('readDeclarations — dependencies set by an actor fact', () => {
  // The step names the fact's constant without calling it: its `establish` stubs before the act.
  it('gives the step that sets a fact the stubs its establish sets', () => {
    const facts = `const hasDefaultAddress = new ActorProperty('a default address', {
  establish: (actor) => customersApi.readProfile.succeedsWith(200, { defaultAddress: 'A1' }),
});`;
    const helpers = readStubHelpers([facts]);
    const file = path.join(root, 'fact.ts');
    fs.writeFileSync(file, `${facts}\nGiven.ActorHasProperty('the {actor} has a default address', hasDefaultAddress);`);

    const declaration = readDeclarations(file, root, helpers).find((found) => found.operation === 'ActorProperty');
    expect(declaration?.deps).toEqual([{ op: 'customersApi.readProfile', failing: false, answered: true }]);
  });

  it('reads the stubs of a fact whose generics name the values of its phrase', () => {
    const facts = `const speaks = new ActorProperty<Customer, { language: string; zone: string; format: () => string }>('a language', {
  establish: (actor, { language }) => customersApi.readProfile.succeedsWith(200, { language }),
});`;
    const file = path.join(root, 'fact-generic.ts');
    fs.writeFileSync(file, `${facts}\nGiven.ActorHasProperty('the {actor} speaks {language:string}', speaks);`);

    const declaration = readDeclarations(file, root, readStubHelpers([facts])).find((found) => found.operation === 'ActorProperty');
    expect(declaration?.deps).toEqual([{ op: 'customersApi.readProfile', failing: false, answered: true }]);
  });

  it('gives the step that sets a fact in place the stubs its establish sets', () => {
    const file = path.join(root, 'fact-inline.ts');
    fs.writeFileSync(
      file,
      `Given.ActorHasProperty('the {actor} has a default address', {
  name: 'a default address',
  establish: (actor) => customersApi.readProfile.succeedsWith(200, { defaultAddress: 'A1' }),
});`,
    );

    expect(readDeclarations(file, root, readStubHelpers([]))[0]?.deps).toEqual([{ op: 'customersApi.readProfile', failing: false, answered: true }]);
  });

  it('follows a helper called in the establish of a fact', () => {
    const facts = `function stubProfile(defaultAddress) { customersApi.readProfile.succeedsWith(200, { defaultAddress }); }
const hasDefaultAddress = new ActorProperty('a default address', { establish: (actor) => stubProfile('A1') });`;
    const helpers = readStubHelpers([facts]);
    const file = path.join(root, 'fact-helper.ts');
    fs.writeFileSync(file, `Given.ActorHasProperty('the {actor} has a default address', hasDefaultAddress);`);

    expect(readDeclarations(file, root, helpers)[0]?.deps).toEqual([{ op: 'customersApi.readProfile', failing: false, answered: true }]);
  });
});

describe('role list', () => {
  // Read without running anything: joined to a 403, it names the refusal « role ».
  it('reads the roles given in second position', () => {
    const [declaration] = readSteps(
      `Given.ActorHasRoles('the {actor} email is unconfirmed', ['emailUnconfirmed'], cb);`,
    );

    expect(declaration?.roleLabels).toEqual(['emailUnconfirmed']);
  });

  it('reads several roles in the written order', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('the {actor} is staff', ['support', 'warehouse'], cb);`);

    expect(declaration?.roleLabels).toEqual(['support', 'warehouse']);
  });

  it('reads an empty list as no role, a withdrawal the model keeps', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('the {actor} acts without merchandiser rights', []);`);

    expect(declaration?.roleLabels).toEqual([]);
  });

  it('says nothing when no array follows', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('the {actor} email is unconfirmed', cb);`);

    expect(declaration?.roleLabels).toBeUndefined();
  });

  // Without a callback a `)` follows the list, not a comma; missing it would lose an explicit role context.
  it('reads the roles when the list is the last argument (no callback)', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('the {actor} acts as a customer', ['customer']);`);

    expect(declaration?.roleLabels).toEqual(['customer']);
  });

  // The matching refusal is raised at run time; the analysis just reads nothing.
  it('ignores an array that is not literal', () => {
    const [declaration] = readSteps(`Given.ActorHasRoles('{actor} is staff', RÔLES, cb);`);

    expect(declaration?.roleLabels).toBeUndefined();
  });

  it('looks for no roles on other operations', () => {
    const [declaration] = readSteps(`When.ActorPerforms('{actor} calls', 'quelque chose', cb);`);

    expect(declaration?.roleLabels).toBeUndefined();
  });
});

describe('authentication label', () => {
  // Same mechanism as the role, another field: authentication (401) is kept apart from role (403).
  it('reads the reason given in second position of an ActorHasInvalidCredentials', () => {
    const [declaration] = readSteps(
      `Given.ActorHasInvalidCredentials('{actor} credentials are invalid', 'invalid credentials', cb);`,
    );

    expect(declaration?.operation).toBe('ActorHasInvalidCredentials');
    expect(declaration?.authLabel).toBe('invalid credentials');
    expect(declaration?.roleLabels).toBeUndefined();
  });

  it('does not fill authLabel for an ActorHasRoles', () => {
    const [declaration] = readSteps(
      `Given.ActorHasRoles('the {actor} email is unconfirmed', ['emailUnconfirmed'], cb);`,
    );

    expect(declaration?.authLabel).toBeUndefined();
    expect(declaration?.roleLabels).toEqual(['emailUnconfirmed']);
  });
});

describe('scope', () => {
  // 062: the scope, granted to the actor or holding the resource, read as a label.
  it('reads the literal scope of an ActorHasAccessToScope and of a ResourceInScope', () => {
    const [access, resource] = readSteps(
      `Given.ActorHasAccessToScope('the {actor} reaches', 'the head office', cb);
       Given.ResourceInScope('the orders of another account', 'another account').applyIn(orderDb, cb);`,
    );

    expect(access?.scopeLabel).toBe('the head office');
    expect(resource?.scopeLabel).toBe('another account');
    expect(access?.roleLabels).toBeUndefined();
  });

  it('reads the label of a fact written over several lines, a trailing comma before its .applyIn', () => {
    const [declaration] = readSteps(
      `Given.ResourceInScope(
           'the orders of another account',
           'another account',
       ).applyIn(orderDb, cb);`,
    );

    expect(declaration?.scopeLabel).toBe('another account');
  });

  it('reads no label when the phrase carries its scope', () => {
    const [declaration] = readSteps(`Given.ResourceInScope('{hash:resource} is on order {order:scope}').applyIn(requestDb, cb);`);

    expect(declaration?.scopeLabel).toBeUndefined();
    expect(declaration?.operation).toBe('ResourceInScope');
  });

  // 065: a fact declared alone names its systems in its `.applyIn`, its scope label 2nd.
  it('reads each system a fact declared alone applies in, and the label it carries 2nd', () => {
    const [state, placed] = readSteps(
      `Given.Fact('a closed session {sessionId:string}')
         .applyIn(shippingDb, (db, { sessionId }) => db.seed(sessionId))
         .applyIn(ordersApi.readOrder, (readOrder) => readOrder.succeedsWith(200, {}))
         .forLegacyScenarios(() => mailbox.reset());
       Given.ResourceInScope('the orders of another account', 'another account')
         .applyIn(orderDb, cb);`,
    );

    expect(state?.facets).toEqual(['shippingDb', 'ordersApi.readOrder']);
    expect(state?.observes).toBeUndefined();
    expect(placed?.facets).toEqual(['orderDb']);
    expect(placed?.scopeLabel).toBe('another account');
  });
});

describe('fact', () => {
  // Read as an identifier; resolved to its name elsewhere.
  it('reads the fact constant of an ActorProperty', () => {
    const [declaration] = readSteps(
      `Given.ActorHasProperty('the {actor} has not completed inscription', notCompleted);`,
    );

    expect(declaration?.operation).toBe('ActorProperty');
    expect(declaration?.propertyRef).toBe('notCompleted');
  });

  it('reads the name of a fact declared in place, never a name nested in its establish', () => {
    const [declaration] = readSteps(
      `Given.ActorHasProperty('the {actor} has an unconfirmed email', {
    establish: () => customersApi.readProfile.succeedsWith(200, customerWith({ name: 'Bob', roles: ['restricted'] })),
    name: 'unconfirmed email',
});`,
    );

    expect(declaration?.propertyName).toBe('unconfirmed email');
    expect(declaration?.propertyRef).toBeUndefined();
  });
});

describe('Cucumber’s options 2nd', () => {
  it('reads what follows the options as if they were not there', () => {
    const [access, roles, invalid, performs] = readSteps(
      `Given.ActorHasAccessToScope('the {actor} reaches', { timeout: 9_000 }, 'the head office', cb);
       Given.ActorHasRoles('the {actor} is restricted', { timeout: 9_000 }, ['emailUnconfirmed'], cb);
       Given.ActorHasInvalidCredentials('the {actor} session expired', { timeout: 9_000 }, 'expired session', cb);
       When.ActorPerforms('the {actor} orders', { timeout: 9_000 }, 'the direct URL', cb);`,
    );

    expect(access?.scopeLabel).toBe('the head office');
    expect(roles?.roleLabels).toEqual(['emailUnconfirmed']);
    expect(invalid?.authLabel).toBe('expired session');
    expect(performs?.defaultWay).toBe('the direct URL');
  });
});

describe('readDeclarations — one form per phrase', () => {
  it('reads each check of a Then.Fact, its verb and what it reads, in the order written', () => {
    const [declaration] = readSteps(`
Then.Fact('the order {orderId:string} is refunded')
  .requested(payments.refundPayment, body('orderId'))
  .changedIn(ordersDb.tables.orders.updated, (rows, { orderId }) => rows.should.contain({ after: { id: orderId } }))
  .unchangedIn(mailbox, throughout('3s'))
  .holdsIn(ordersDb, (db, { orderId }) => db.statusOf(orderId), (status) => status.should.equal('REFUNDED'));
`);

    expect(declaration?.operation).toBe('Fact');
    expect(declaration?.checks).toEqual([
      { verb: 'requested', observes: 'payments.refundPayment' },
      { verb: 'changedIn', observes: 'ordersDb.tables.orders.updated' },
      { verb: 'unchangedIn', observes: 'mailbox' },
      { verb: 'holdsIn', observes: 'ordersDb' },
    ]);
    expect(declaration?.observes).toBeUndefined();
  });

  it('reads the Cucumber options of a Then.Fact apart from its checks', () => {
    const [declaration] = readSteps(`Then.Fact('the order is refunded', { timeout: 60_000 }).holdsIn(ordersDb, (db) => db.statusOf('o-1'), (status) => status.should.equal('REFUNDED'));`);

    expect(declaration?.checks).toEqual([{ verb: 'holdsIn', observes: 'ordersDb' }]);
  });
});

describe('readDeclarations — an absence in a check of a Then.Fact', () => {
  it('reads as an absence a callback whose whole result is should.beEmpty, on what was read or on a selection of it', () => {
    const [declaration] = readSteps(`
Then.Fact('nothing is shown')
  .shown(Layout.toasts, within('6s'), (rows) => rows.should.beEmpty())
  .shown(OrdersPage.orders, within('5s'), (rows, { orderId }) =>
    rows.where({ id: orderId }).should.beEmpty(),
  )
  .shown(OrdersPage.lines, (rows, { orderId }) => {
    return rows.filter((row) => row.id === orderId).should.beEmpty();
  })
  .shown(CartPage.lines, (rows) => {
    rows.should.haveCount(2);
    rows.where({ gift: true }).should.beEmpty();
  })
  .shown(CartPage.total, (rows) => rows.should.contain({ text: '0' }));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'shown', observes: 'Layout.toasts', absent: true },
      { verb: 'shown', observes: 'OrdersPage.orders', absent: true },
      { verb: 'shown', observes: 'OrdersPage.lines', absent: true },
      { verb: 'shown', observes: 'CartPage.lines' },
      { verb: 'shown', observes: 'CartPage.total' },
    ]);
  });

  it('reads as an absence a callback whose whole result is should.beAbsent, on what the browser keeps', () => {
    const [declaration] = readSteps(`
Then.Fact('the browser keeps no cart')
  .holdsIn(shopStorage.keys.cart, within('5s'), (lines) => lines.should.beAbsent())
  .holdsIn(shopStorage.keys.savedForLater, (lines) => lines.should.contain({ sku: 'desk-lamp' }));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'holdsIn', observes: 'shopStorage.keys.cart', absent: true },
      { verb: 'holdsIn', observes: 'shopStorage.keys.savedForLater' },
    ]);
  });

  it('reads as an absence the check of a system read first, whatever the reading is written as', () => {
    const [declaration] = readSteps(`
Then.Fact('no request is recorded for {orderId:string}')
  .holdsIn(requestsDb, (db, { orderId }) => db.ofOrder(orderId), (found) => found.should.beEmpty())
  .holdsIn(ordersDb, within('5s'), async (db, { orderId }) => {
    const rows = await db.tables.orders.rows({ id: orderId });
    return rows;
  }, (rows) => rows.should.beEmpty())
  .holdsIn(auditDb, (db) => db.entries(), (entries) => entries.should.haveCount(1));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'holdsIn', observes: 'requestsDb', absent: true },
      { verb: 'holdsIn', observes: 'ordersDb', absent: true },
      { verb: 'holdsIn', observes: 'auditDb' },
    ]);
  });

  it('reads each check within its own arguments, and a reading given by its name', () => {
    const [declaration] = readSteps(`
Then.Fact('the order is kept and nothing is requested')
  .holdsIn(ordersDb, (db) => expect(db.count()).toBe(1))
  .holdsIn(requestsDb, readRequests, (found) => found.should.beEmpty())
  .holdsIn(auditDb, within('5s'), (entries) => entries.should.beEmpty());
`);

    expect(declaration?.checks).toEqual([
      { verb: 'holdsIn', observes: 'ordersDb' },
      { verb: 'holdsIn', observes: 'requestsDb', absent: true },
      { verb: 'holdsIn', observes: 'auditDb', absent: true },
    ]);
  });
});

describe('readDeclarations — the verb follows the family of the target', () => {
  it('reads each verb of a check, and the target it observes', () => {
    const [declaration] = readSteps(`
Then.Fact('the order is refunded')
  .requested(payments.refundPayment, body('orderId'))
  .notRequested(inventory, immediately())
  .sent(mailbox.report, within('5s'), body('to'))
  .notSent(orderEvents.topics.orders, throughout('3s'))
  .shown(Layout.toasts, within('5s'), (toasts) => toasts)
  .notShown(Layout.errors, throughout('3s'));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'requested', observes: 'payments.refundPayment' },
      { verb: 'notRequested', observes: 'inventory' },
      { verb: 'sent', observes: 'mailbox.report' },
      { verb: 'notSent', observes: 'orderEvents.topics.orders' },
      { verb: 'shown', observes: 'Layout.toasts' },
      { verb: 'notShown', observes: 'Layout.errors' },
    ]);
  });

  it('reads .not before a verb as the negation the library checks, and .appears as a verb of the screen', () => {
    const [declaration] = readSteps(`
Then.Fact('the order is refunded, quietly')
  .not.requested(inventory, immediately())
  .not.createdIn(ordersDb.tables.orders, throughout('3s'))
  .appears(Layout.toasts, within('5s'))
  .not.appears(PaymentPage.confirm, immediately())
  .disappears(PaymentPage.confirm, within('5s'))
  .not.disappears(Layout.banner, throughout('3s'))
  .not.shown(PaymentPage.error, once.shown(PaymentPage.title));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'notRequested', observes: 'inventory' },
      { verb: 'notCreatedIn', observes: 'ordersDb.tables.orders.created' },
      { verb: 'appears', observes: 'Layout.toasts' },
      { verb: 'notAppears', observes: 'PaymentPage.confirm' },
      { verb: 'disappears', observes: 'PaymentPage.confirm' },
      { verb: 'notDisappears', observes: 'Layout.banner' },
      { verb: 'notShown', observes: 'PaymentPage.error' },
    ]);
  });

  // The report links a tile to its payload by the facet's runtime name: the verb says which facet it reads.
  it('reads a change said by the verb as the facet of the table it names', () => {
    const [declaration] = readSteps(`
Then.Fact('the order is cancelled')
  .updatedIn(ordersDb.tables.orders, (updates) => updates)
  .notCreatedIn(ordersDb.tables.orders, immediately())
  .removedFrom(stockAlerts.keys.alerts, (removals) => removals)
  .notRemovedFrom(catalogDb.collections.products, immediately())
  .createdIn(ordersDb.tables.audit, (rows) => rows)
  .notUpdatedIn(ordersDb.tables.orders, throughout('3s'));
`);

    expect(declaration?.checks).toEqual([
      { verb: 'updatedIn', observes: 'ordersDb.tables.orders.updated' },
      { verb: 'notCreatedIn', observes: 'ordersDb.tables.orders.created' },
      { verb: 'removedFrom', observes: 'stockAlerts.keys.alerts.removed' },
      { verb: 'notRemovedFrom', observes: 'catalogDb.collections.products.removed' },
      { verb: 'createdIn', observes: 'ordersDb.tables.audit.created' },
      { verb: 'notUpdatedIn', observes: 'ordersDb.tables.orders.updated' },
    ]);
  });
});

describe('values followed to their constant', () => {
  function write(relative: string, source: string): void {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), source);
  }

  it('reads the members of a constant object of the same file, nested included', () => {
    const [declaration] = readSteps(`
const ROLES = { admin: 'admin', staff: { warehouse: 'warehouse' } } as const;
Given.ActorHasRoles('the {actor} is staff', [ROLES.admin, ROLES.staff.warehouse], cb);
`);

    expect(declaration?.roleLabels).toEqual(['admin', 'warehouse']);
  });

  it('reads a constant array whole, and spread beside a literal', () => {
    const found = readSteps(`
const STAFF = ['support', 'warehouse'];
Given.ActorHasRoles('the {actor} is staff', STAFF, cb);
Given.ActorHasRoles('the {actor} is an admin', [...STAFF, 'admin'], cb);
`);

    expect(found.map((declaration) => declaration.roleLabels)).toEqual([['support', 'warehouse'], ['support', 'warehouse', 'admin']]);
  });

  it('reads an enum member', () => {
    const [declaration] = readSteps(`
enum Role { Admin = 'admin', Warehouse = "warehouse" }
Given.ActorHasRoles('the {actor} is an admin', [Role.Admin], cb);
`);

    expect(declaration?.roleLabels).toEqual(['admin']);
  });

  it('reads a template whose holes are constants', () => {
    const [declaration] = readSteps(`
const PREFIX = 'support';
Given.ActorHasRoles('the {actor} is an admin', [\`\${PREFIX}-admin\`], cb);
`);

    expect(declaration?.roleLabels).toEqual(['support-admin']);
  });

  it('follows a constant imported from a file of the project, through a re-export', () => {
    write('semantics/roles.ts', "export const BASE_ROLES = ['support'] as const;\nexport const ROLES = { admin: 'admin' };\n");
    write('semantics/index.ts', "export * from './roles';\n");
    const [declaration] = readSteps(`
import { BASE_ROLES, ROLES as R } from './semantics';
Given.ActorHasRoles('the {actor} is an admin', [...BASE_ROLES, R.admin], cb);
`);

    expect(declaration?.roleLabels).toEqual(['support', 'admin']);
  });

  it('follows the reason, the scope and the ways the same way', () => {
    const found = readSteps(`
const REASONS = { expired: 'expired session' };
const HEAD_OFFICE = 'the head office';
const WAYS = { url: 'the direct URL', tab: 'the tab' };
Given.ActorHasInvalidCredentials('{actor} credentials are invalid', REASONS.expired, cb);
Given.ActorHasAccessToScope('{actor} works at the head office', HEAD_OFFICE, cb);
When.ActorPerforms('the {actor} opens the board', WAYS.url, cb).via(WAYS.tab, cb);
`);

    expect(found.map((declaration) => declaration.authLabel ?? declaration.scopeLabel ?? declaration.defaultWay)).toEqual([
      'expired session',
      'the head office',
      'the direct URL',
    ]);
    expect(found[2]?.ways).toEqual(['the tab']);
  });

  it('refuses a value a function computes, with its file and line', () => {
    const [declaration] = readSteps(`
Given.ActorHasRoles('the {actor} is an admin', [rolesOf('admin')], cb);
`);

    expect(declaration?.roleLabels).toBeUndefined();
    expect(declaration?.unreadValues).toEqual([{ file: 'steps.ts', line: 2, expression: "rolesOf('admin')", cause: 'call' }]);
  });

  it('refuses a method called on a constant', () => {
    const [declaration] = readSteps(`
const STAFF = ['support', 'warehouse'];
Given.ActorHasRoles('the {actor} is staff', STAFF.map((role) => role.toUpperCase()), cb);
`);

    expect(declaration?.unreadValues?.map((value) => value.cause)).toEqual(['call']);
  });

  it('names what it cannot follow: a let, a package import, an unknown name', () => {
    const found = readSteps(`
import { PACKAGED } from 'some-package';
let role = 'admin';
Given.ActorHasRoles('the {actor} is an admin', [role], cb);
Given.ActorHasRoles('the {actor} is packaged', [PACKAGED], cb);
Given.ActorHasRoles('the {actor} is unknown', [NOWHERE], cb);
`);

    expect(found.flatMap((declaration) => declaration.unreadValues ?? [])).toEqual([
      { file: 'steps.ts', line: 4, expression: 'role', cause: 'unfollowed' },
      { file: 'steps.ts', line: 5, expression: 'PACKAGED', cause: 'unfollowed' },
      { file: 'steps.ts', line: 6, expression: 'NOWHERE', cause: 'unfollowed' },
    ]);
  });

  it('follows the name of a fact declared in place to its constant', () => {
    const [declaration] = readSteps(`
const PROPERTIES = { restricted: 'unconfirmed email' };
Given.ActorHasProperty('the {actor} has an unconfirmed email', { name: PROPERTIES.restricted, establish: () => {} });
`);

    expect(declaration?.propertyName).toBe('unconfirmed email');
  });

  it('refuses the name of a fact declared in place that a function computes', () => {
    const [declaration] = readSteps(`
Given.ActorHasProperty('the {actor} has an unconfirmed email', { name: nameOf('x'), establish: () => {} });
`);

    expect(declaration?.propertyName).toBeUndefined();
    expect(declaration?.unreadValues).toEqual([{ file: 'steps.ts', line: 2, expression: "nameOf('x')", cause: 'call' }]);
  });

  it('reads nothing where the operation has no label: a callback in 2nd position is not a value', () => {
    const [declaration] = readSteps(`
Given.ActorHasAccessToScope('{actor} owns {order:scope}', ({ actor }) => actor.join(order()), cb);
When.ActorPerforms('the {actor} opens the board', ({ actor }) => actor.navigate(pathOf('board')));
`);

    expect(declaration?.unreadValues).toBeUndefined();
  });
});

describe('readDeclarations — the trigger a step chooses with .by', () => {
  it('reads a trigger written in plain, a placeholder of the phrase, or an expression it cannot read', () => {
    const [plain, placeholder, computed, none] = readSteps(`
When.ActorPerforms('{customer} lists the orders', ({ customer }) => customer.performs(listOrders.by('v2')));
When.ActorPerforms('{customer} lists the orders on the {api} API', ({ customer, api }) => customer.performs(listOrders.by(api)));
When.ActorPerforms('{customer} lists the orders the old way', ({ customer }) => customer.performs(listOrders.by(api === 'new' ? 'v2' : 'v1')));
When.ActorPerforms('{customer} reads the order', ({ customer }) => customer.performs(readOrder));
`);

    expect(plain).toMatchObject({ performs: 'listOrders', performsTrigger: { kind: 'named', name: 'v2' } });
    expect(placeholder).toMatchObject({ performs: 'listOrders', performsTrigger: { kind: 'placeholder', name: 'api' } });
    expect(computed).toMatchObject({ performs: 'listOrders', performsTrigger: { kind: 'unread', expression: "api === 'new' ? 'v2' : 'v1'" } });
    expect(none?.performs).toBe('readOrder');
    expect(none?.performsTrigger).toBeUndefined();
  });

  it('reads a placeholder through a type assertion, which does not change its value', () => {
    const [declaration] = readSteps(`When.ActorPerforms('{customer} lists the orders on the {api} API', ({ customer, api }) => customer.performs(listOrders.by(api as Api)));`);

    expect(declaration?.performsTrigger).toEqual({ kind: 'placeholder', name: 'api' });
  });

  it('reads the trigger each way of doing chooses', () => {
    const [declaration] = readSteps(`
When.ActorPerforms('{customer} orders {sku}', 'the current route', ({ customer, sku }) => customer.performs(placeOrder.by('current'), sku))
  .via('the legacy route', ({ customer, sku }) => customer.performs(placeOrder.by("legacy"), sku));
`);

    expect(declaration?.performsTrigger).toEqual({ kind: 'named', name: 'current' });
    expect(declaration?.wayTriggers).toEqual({ 'the legacy route': { kind: 'named', name: 'legacy' } });
    expect(declaration?.wayLines).toEqual({ 'the legacy route': 3 });
  });
});

describe('readDeclarations — a When of gestures', () => {
  it('reads its operation and the ways chained to it', () => {
    const [declaration] = readSteps(`
When.ActorInteractsWithUI('the {actor} opens the board', 'the direct URL', ({ actor }) => actor.navigate('/tasks'))
  .via('the Tasks tab', ({ actor }) => actor.choose(Layout.tabs, 'Tasks'));
`);

    expect([declaration?.operation, declaration?.defaultWay, declaration?.ways]).toEqual(['ActorInteractsWithUI', 'the direct URL', ['the Tasks tab']]);
  });

  it('reads who acts before the gesture, among several actors of the phrase', () => {
    const [declaration] = readSteps(`
When.ActorInteractsWithUI('the {customer} shows the board to the {agent}', async ({ customer, agent }) => {
  await agent.click(Board.share);
});
`);

    expect(declaration?.performer).toBe('agent');
  });

  it('reads who makes the gesture, past a call on something the callback was not given', () => {
    const [declaration] = readSteps(`
When.ActorInteractsWithUI('the {customer} shows the board to the {agent}', async ({ customer, agent: supervisor }) => {
  const rows = await db.select(board);
  await supervisor.click(Board.share);
});
`);

    expect(declaration?.performer).toBe('agent');
  });
});
