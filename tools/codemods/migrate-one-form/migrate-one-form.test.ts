import { describe, expect, it } from 'vitest';
import { migrateOneForm } from './migrate-one-form';

const shown = new Set(['CartPage.lines', 'Layout.toasts.shown']);
const migrated = (source: string) => migrateOneForm(source, { shown }).content;

describe('migrateOneForm: the head, then its body chained', () => {
  it('turns a change into Then.Fact(…).changedIn, the arguments as written', () => {
    expect(migrated(`Then.SideEffect('a mail is sent', mailbox, within('5s'), (mails) => check(mails));`)).toBe(
      `Then.Fact('a mail is sent').changedIn(mailbox, within('5s'), (mails) => check(mails));`,
    );
    expect(migrated(`Then.SideEffect('the following order is recorded:', ordersDb.tables.orders.created);`)).toBe(
      `Then.Fact('the following order is recorded:').changedIn(ordersDb.tables.orders.created, (rows, { table }) => Asserts.contains(rows, table));`,
    );
  });

  it('keeps the options of Cucumber in the head', () => {
    expect(migrated(`Then.SideEffect('slow', { timeout: 60_000 }, mailbox, (mails) => check(mails));`)).toBe(
      `Then.Fact('slow', { timeout: 60_000 }).changedIn(mailbox, (mails) => check(mails));`,
    );
  });

  it('keeps the type arguments of the head', () => {
    expect(migrated(`Given.State<{ order: string }>(phrase, orders, (_orders, { order }) => order.length);`)).toBe(
      `Given.State<{ order: string }>(phrase).applyIn(orders, (_orders, { order }) => order.length);`,
    );
  });

  it('keeps in the head the options of Cucumber a constant holds', () => {
    expect(migrated(`const slow = { timeout: 60_000 };\nThen.SideEffect('slow', slow, mailbox, (mails) => check(mails));`)).toBe(
      `const slow = { timeout: 60_000 };\nThen.Fact('slow', slow).changedIn(mailbox, (mails) => check(mails));`,
    );
  });

  it('keeps a call written over several lines, after its first line', () => {
    expect(
      migrated(`Then.SideEffect('a mail is sent to {to:string}', mailbox, (mails, { to }) =>
  Asserts.contains(mails, { to }),
);`),
    ).toBe(`Then.Fact('a mail is sent to {to:string}').changedIn(mailbox, (mails, { to }) =>
  Asserts.contains(mails, { to }),
);`);
  });

  it('puts each check on its own line when the phrase was alone on its line', () => {
    expect(
      migrated(`Then.SideEffect(
  'an order of {quantity:int} is recorded',
  ordersDb.tables.orders.created,
  (created, { quantity }) =>
    Asserts.contains(created, { quantity }),
);`),
    ).toBe(`Then.Fact('an order of {quantity:int} is recorded')
  .changedIn(
    ordersDb.tables.orders.created,
    (created, { quantity }) =>
      Asserts.contains(created, { quantity }),
  );`);
  });

  it('keeps the comments between the arguments of a call laid over several lines', () => {
    expect(
      migrated(`Then.SideEffect(
    'a toast is shown',
    Layout.toasts,
    within('5s'),
    // A journal yields unknown[].
    (toasts: unknown[]) => check(toasts),
);`),
    ).toBe(`Then.Fact('a toast is shown')
  .changedIn(
    Layout.toasts,
    within('5s'),
    // A journal yields unknown[].
    (toasts: unknown[]) => check(toasts),
  );`);
  });

  // The former head took the budget anywhere after the system; a check takes it right after its system.
  it('puts the budget right after the system, before the marker', () => {
    expect(migrated(`const RENDER = within('5s');\nThen.SideEffect('the section is visible', CartPage.lines, Asserts.visible(), RENDER);`)).toBe(
      `const RENDER = within('5s');\nThen.Fact('the section is visible').holdsIn(CartPage.lines, RENDER, Asserts.visible());`,
    );
  });

  it('turns an absence into .unchangedIn, saying when to read: immediately() without a window', () => {
    expect(migrated(`Then.SideEffect('no order is recorded', ordersDb.tables.orders, Asserts.none());`)).toBe(
      `Then.Fact('no order is recorded').unchangedIn(ordersDb.tables.orders, immediately());`,
    );
    expect(migrated(`Then.SideEffect('no mail is sent', mailbox, throughout('3s'), Asserts.none());`)).toBe(
      `Then.Fact('no mail is sent').unchangedIn(mailbox, throughout('3s'));`,
    );
  });

  it('reads an absence under within once, as it played, and leaves it to a person', () => {
    const result = migrateOneForm(
      `import { Asserts, Then, within } from '@semantic-cucumber/cucumber';\nThen.SideEffect('no alert', notifications.createStockAlert, within('5s'), Asserts.none());`,
      { shown, file: 'x.ts' },
    );

    expect(result.content).toBe(
      `import { Asserts, immediately, Then, within } from '@semantic-cucumber/cucumber';\nThen.Fact('no alert').unchangedIn(notifications.createStockAlert, immediately());`,
    );
    expect(result.manual).toEqual([
      'x.ts:2  an absence under within passed at the first round: now immediately(), as it played. If the effect may arrive later, write throughout(…)',
    ]);
  });

  it('turns an absence filtered by its callback into the filter of .unchangedIn', () => {
    expect(
      migrated(`Then.SideEffect('no mail about {orderId:string}', mailbox, throughout('3s', '500ms'), (delta, { orderId }) =>
  Asserts.absent(mailsAbout(delta, orderId)),
);`),
    ).toBe(`Then.Fact('no mail about {orderId:string}').unchangedIn(mailbox, throughout('3s', '500ms'), (delta, { orderId }) =>
  mailsAbout(delta, orderId),
);`);
  });

  it('reads what a page shows by .holdsIn, an empty one as an empty projection', () => {
    expect(migrated(`Then.SideEffect('the cart holds {name:string}', CartPage.lines, within('5s'), (rows, { name }) => Asserts.contains(rows, { name }));`)).toBe(
      `Then.Fact('the cart holds {name:string}').holdsIn(CartPage.lines, within('5s'), (rows, { name }) => Asserts.contains(rows, { name }));`,
    );
    expect(migrated(`Then.SideEffect('no toast is shown anymore', Layout.toasts.shown, within('6s'), Asserts.none());`)).toBe(
      `Then.Fact('no toast is shown anymore').holdsIn(Layout.toasts.shown, within('6s'), (rows) => Asserts.absent(rows));`,
    );
    expect(migrated(`Then.SideEffect('the cart is listed:', CartPage.lines, within('5s'), Asserts.matchExpected());`)).toBe(
      `Then.Fact('the cart is listed:').holdsIn(CartPage.lines, within('5s'), (rows, { table }) => Asserts.contains(rows, table));`,
    );
    // The DataTable compared without a callback: the check now writes the comparison out.
    expect(migrated(`Then.SideEffect('the cart is listed:', CartPage.lines, within('5s'));`)).toBe(
      `Then.Fact('the cart is listed:').holdsIn(CartPage.lines, within('5s'), (rows, { table }) => Asserts.contains(rows, table));`,
    );
  });

  it('turns an outbound call into .requestedIn, and a state into .holdsIn', () => {
    expect(migrated(`Then.OperationRequested('a refund for {orderId:string}', payments.refundPayment, within('5s'), body('orderId'));`)).toBe(
      `Then.Fact('a refund for {orderId:string}').requestedIn(payments.refundPayment, within('5s'), body('orderId'));`,
    );
    expect(migrated(`Then.State('the session {id:string} is open', db, throughout('3s'), (db, { id }) => db.open(id));`)).toBe(
      `Then.Fact('the session {id:string} is open').holdsIn(db, throughout('3s'), (db, { id }) => db.open(id));`,
    );
  });

  it('chains the system of a short Given.State', () => {
    expect(migrated(`Given.State('a session {id:string}', db, (db, { id }) => db.seed(id));`)).toBe(
      `Given.State('a session {id:string}').applyIn(db, (db, { id }) => db.seed(id));`,
    );
  });

  it('puts the only way of an act back in its head', () => {
    expect(migrated(`When.ActorPerforms('{actor} orders').way(({ actor }) => actor.order());`)).toBe(
      `When.ActorPerforms('{actor} orders', ({ actor }) => actor.order());`,
    );
    expect(migrated(`When.ActorPerforms('slow', { timeout: 60_000 }).way(({ actor }) => actor.order());`)).toBe(
      `When.ActorPerforms('slow', { timeout: 60_000 }, ({ actor }) => actor.order());`,
    );
  });

  it('puts the default way in the head, named, and chains the other ways by .via', () => {
    expect(migrated(`When.ActorPerforms('{actor} opens the board').way('the URL', ({ actor }) => actor.go('/')).way('the tab', ({ actor }) => actor.tab());`)).toBe(
      `When.ActorPerforms('{actor} opens the board', 'the URL', ({ actor }) => actor.go('/')).via('the tab', ({ actor }) => actor.tab());`,
    );
  });

  it('moves the default way of an act laid over several lines up to its head, the others kept on their lines', () => {
    expect(
      migrated(`When.ActorPerforms('{visitor} signs in')
  .way('the button', async ({ visitor }) => {
    await visitor.navigate('/login');
    await visitor.click(LoginPage.signIn);
  })
  .way('the Enter key', async ({ visitor }) => {
    await visitor.press('Enter');
  });`),
    ).toBe(`When.ActorPerforms('{visitor} signs in', 'the button', async ({ visitor }) => {
  await visitor.navigate('/login');
  await visitor.click(LoginPage.signIn);
})
  .via('the Enter key', async ({ visitor }) => {
    await visitor.press('Enter');
  });`);
  });

  it('keeps .forLegacyScenarios after the body', () => {
    expect(migrated(`Then.State('open', db, (db) => db.open()).forLegacyScenarios(function () { return 1; });`)).toBe(
      `Then.Fact('open').holdsIn(db, (db) => db.open()).forLegacyScenarios(function () { return 1; });`,
    );
  });

  it('imports immediately where it writes it', () => {
    expect(
      migrated(`import { Asserts, Then } from '@semantic-cucumber/cucumber';
Then.SideEffect('no order is recorded', ordersDb.tables.orders, Asserts.none());`),
    ).toBe(`import { Asserts, immediately, Then } from '@semantic-cucumber/cucumber';
Then.Fact('no order is recorded').unchangedIn(ordersDb.tables.orders, immediately());`);
  });

  it('touches nothing already in one form', () => {
    const untouched = [
      `Given.State('a session').applyIn(db, (db) => db.seed());`,
      `Then.Fact('the order is placed').changedIn(created, (rows) => rows);`,
      `When.ActorPerforms('{actor} orders', ({ actor }) => actor);`,
      `When.ActorPerforms('{actor} opens the board', 'the URL', ({ actor }) => actor).via('the tab', ({ actor }) => actor);`,
      `Then.Result('{actor} is shown', ({ actor }) => actor);`,
    ];
    for (const source of untouched) expect(migrateOneForm(source, { shown })).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('leaves to a person what has no form of its own', () => {
    const { manual, content } = migrateOneForm(
      [
        `Given.State('a session', db, within('2s'), (db) => db.seed());`,
        `Then.SideEffect('stays sent', mailbox, throughout('3s'), (mails) => { check(mails); });`,
      ].join('\n'),
      { shown, file: 'x.ts' },
    );

    expect(manual).toEqual([
      'x.ts:1  a Given.State with a budget: .applyIn takes none, write it by hand',
      'x.ts:2  a presence held over a window, or an absence a callback asserts in a block: write .changedIn(…, within(…)) or .unchangedIn(…, throughout(…), filter) by hand',
    ]);
    expect(content.split('\n')).toEqual([
      `Given.State('a session', db, within('2s'), (db) => db.seed());`,
      `Then.SideEffect('stays sent', mailbox, throughout('3s'), (mails) => { check(mails); });`,
    ]);
  });
});
