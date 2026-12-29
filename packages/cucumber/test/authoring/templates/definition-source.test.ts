import { describe, expect, it } from 'vitest';
import { definitionSource, inLineEndingsOf, insertDefinition } from '../../../src/authoring/templates/definition-source';
import { actorTypesNamedIn, inferPhrase, phrasePattern } from '../../../src/authoring/planning/phrase-inference';

const STYLE = { indent: '    ', quote: "'" } as const;
const marked = (generated: { text: string; cursor: number }) => `${generated.text.slice(0, generated.cursor)}|${generated.text.slice(generated.cursor)}`;

describe('the code of a new Given', () => {
  it('stubs an external operation, the cursor in its answer', () => {
    const source = definitionSource(
      { keyword: 'Given', operation: 'State', pattern: 'the parcel {tracking:string} is found', slots: [{ name: 'tracking', type: 'string', value: 'abc' }], facets: [{ expression: 'carrier.findParcel', parameter: 'findParcel', preparation: { kind: 'succeeds' } }] },
      STYLE,
    );
    expect(marked(source)).toBe(
      "Given.Fact(\n    'the parcel {tracking:string} is found',\n).applyIn(\n    carrier.findParcel,\n    (findParcel, { tracking }) => findParcel.succeedsWith(200, {|}),\n);",
    );
  });

  it('applies a fact in each of its systems, each prepared as asked, the cursor in the first one left to write', () => {
    const source = definitionSource(
      {
        keyword: 'Given',
        operation: 'State',
        pattern: 'the order {orderId:string} was paid',
        slots: [{ name: 'orderId', type: 'string', value: 'o-2' }],
        facets: [
          { expression: 'payments.refundPayment', parameter: 'refundPayment', preparation: { kind: 'failsWith', status: 503 } },
          { expression: 'ordersDb', parameter: 'ordersDb', preparation: { kind: 'insert', part: 'tables.orders' } },
        ],
      },
      STYLE,
    );
    expect(marked(source)).toBe(
      "Given.Fact(\n    'the order {orderId:string} was paid',\n).applyIn(\n    payments.refundPayment,\n    (refundPayment, { orderId }) => refundPayment.failsWith(503),\n).applyIn(\n    ordersDb,\n    (ordersDb, { orderId }) => ordersDb.tables.orders.insert({|}),\n);",
    );
  });

  it('leaves the cursor after the definition when nothing is left to write', () => {
    const source = definitionSource(
      { keyword: 'Given', operation: 'State', pattern: 'the catalog is down', slots: [], facets: [{ expression: 'catalog.readProduct', parameter: 'readProduct', preparation: { kind: 'unavailable' } }, { expression: 'inventory.reserveStock', parameter: 'reserveStock', preparation: { kind: 'unknownResource' } }] },
      STYLE,
    );
    expect(marked(source)).toBe(
      "Given.Fact(\n    'the catalog is down',\n).applyIn(\n    catalog.readProduct,\n    (readProduct) => readProduct.unavailable(),\n).applyIn(\n    inventory.reserveStock,\n    (reserveStock) => reserveStock.unknownResource(),\n);|",
    );
  });

  it('leaves the set-up of a system to write, the cursor in the body', () => {
    const source = definitionSource({ keyword: 'Given', operation: 'State', pattern: 'a shipment exists', slots: [], facets: [{ expression: 'shippingDb', parameter: 'shippingDb', preparation: { kind: 'written' } }] }, STYLE);
    expect(marked(source)).toBe("Given.Fact(\n    'a shipment exists',\n).applyIn(\n    shippingDb,\n    (shippingDb) => {\n        |\n    },\n);");
  });

  it('places resources in a scope named in clear when no slot carries it', () => {
    const source = definitionSource(
      { keyword: 'Given', operation: 'ResourceInScope', pattern: 'a request {hash:resource}', slots: [{ name: 'hash', type: 'resource', value: 'h' }], target: { expression: 'shippingDb', parameter: 'shippingDb', isOperation: false }, scopeLabel: "the customer's account" },
      STYLE,
    );
    expect(marked(source)).toBe(
      "Given.ResourceInScope(\n    'a request {hash:resource}',\n    'the customer\\'s account',\n).applyIn(\n    shippingDb,\n    (shippingDb, { hash }) => {\n        |\n    },\n);",
    );
  });

  it('places resources in the scope a slot carries, the system by .applyIn', () => {
    const source = definitionSource(
      { keyword: 'Given', operation: 'ResourceInScope', pattern: 'a request {hash:resource} on order {order:scope}', slots: [{ name: 'hash', type: 'resource', value: 'h' }, { name: 'order', type: 'scope', value: 's' }], target: { expression: 'shippingDb', parameter: 'shippingDb', isOperation: false } },
      STYLE,
    );
    expect(marked(source)).toBe(
      "Given.ResourceInScope(\n    'a request {hash:resource} on order {order:scope}',\n).applyIn(\n    shippingDb,\n    (shippingDb, { hash, order }) => {\n        |\n    },\n);",
    );
  });

  const actorSlot = { name: 'actor', type: 'actor', value: 'merchandiser' } as const;
  const orderSlot = { name: 'order', type: 'scope', value: 's' } as const;

  it("grants the actor the phrase's scope in a system the application reads, prepared as asked", () => {
    const source = definitionSource(
      {
        keyword: 'Given',
        operation: 'ActorHasAccessToScope',
        pattern: 'a {actor} with access to order {order:scope}',
        slots: [actorSlot, orderSlot],
        access: { expression: 'accessDb', parameter: 'accessDb', preparation: { kind: 'insert', part: 'tables.grants' } },
      },
      STYLE,
    );
    expect(marked(source)).toBe("Given.ActorHasAccessToScope(\n    'a {actor} with access to order {order:scope}',\n    ({ actor, order }) => accessDb.tables.grants.insert({|}),\n);");
  });

  it("grants it in the actor's credentials, the body left to write: the library calls nothing of its own there", () => {
    const source = definitionSource({ keyword: 'Given', operation: 'ActorHasAccessToScope', pattern: 'a {actor} with access to order {order:scope}', slots: [actorSlot, orderSlot] }, STYLE);
    expect(marked(source)).toBe("Given.ActorHasAccessToScope(\n    'a {actor} with access to order {order:scope}',\n    ({ actor, order }) => {\n        |\n    },\n);");
  });

  it('presents an actor by its name and type, whatever article the step writes', () => {
    const source = definitionSource({ keyword: 'Given', operation: 'ActorIs', pattern: '{actorName} is a(n) {actorType}', slots: [] }, STYLE);
    expect(marked(source)).toBe("Given.Actor(\n    '{actorName} is a(n) {actorType}',\n    ({ actorName, actorType }) => Actors.create(actorName, actorType),\n);|");
  });

  it('gives the actor its roles, the library applying them', () => {
    const source = definitionSource({ keyword: 'Given', operation: 'ActorHasRoles', pattern: 'the {actor} is allowed to refund', slots: [actorSlot], roles: ['refund', 'read-orders'] }, STYLE);
    expect(marked(source)).toBe("Given.ActorHasRoles(\n    'the {actor} is allowed to refund',\n    ['refund', 'read-orders'],\n);|");
  });

  it('names a property of the actor, how it is established left to write', () => {
    const source = definitionSource({ keyword: 'Given', operation: 'ActorProperty', pattern: 'the {actor} is unknown to the CRM', slots: [actorSlot], propertyName: 'unknown to the CRM' }, STYLE);
    expect(marked(source)).toBe("Given.ActorHasProperty(\n    'the {actor} is unknown to the CRM',\n    {\n        name: 'unknown to the CRM',\n        establish: (actor) => {\n            |\n        },\n    },\n);");
  });

  it('says the actor signed in or out with no callback, the library applying it', () => {
    expect(marked(definitionSource({ keyword: 'Given', operation: 'ActorSignedOut', pattern: 'the {actor} is signed out', slots: [actorSlot] }, STYLE))).toBe("Given.ActorSignedOut(\n    'the {actor} is signed out',\n);|");
    expect(definitionSource({ keyword: 'Given', operation: 'ActorSignedIn', pattern: 'the {actor} is signed in', slots: [actorSlot] }, STYLE).text).toBe("Given.ActorSignedIn(\n    'the {actor} is signed in',\n);");
  });

  it('spoils the credentials for the reason given, how left to write', () => {
    const source = definitionSource({ keyword: 'Given', operation: 'ActorHasInvalidCredentials', pattern: "the {actor}'s session has expired", slots: [actorSlot], motif: 'expired session' }, STYLE);
    expect(marked(source)).toBe("Given.ActorHasInvalidCredentials(\n    'the {actor}\\'s session has expired',\n    'expired session',\n    ({ actor }) => {\n        |\n    },\n);");
  });
});

describe('the code of a new Then', () => {
  // lib 105: the verb follows the family of what is observed, and names what its callback receives.
  it('checks a table change by its verb, the rows of that change first', () => {
    const table = { expression: 'shippingDb.tables.shipment', parameter: 'shipment', isOperation: false };
    const created = definitionSource({ keyword: 'Then', operation: 'createdIn', pattern: 'a shipment is created for order {order:string}', slots: [{ name: 'order', type: 'string', value: 's' }], target: table }, STYLE);
    expect(marked(created)).toBe("Then.Fact(\n    'a shipment is created for order {order:string}',\n).createdIn(\n    shippingDb.tables.shipment,\n    (created, { order }) => {\n        |\n    },\n);");
    expect(definitionSource({ keyword: 'Then', operation: 'updatedIn', pattern: 'it is renamed', slots: [], target: table }, STYLE).text).toContain(').updatedIn(\n    shippingDb.tables.shipment,\n    (updated) => {');
    expect(definitionSource({ keyword: 'Then', operation: 'removedFrom', pattern: 'it is gone', slots: [], target: table }, STYLE).text).toContain(').removedFrom(\n    shippingDb.tables.shipment,\n    (removed) => {');
  });

  it('checks a call by .requested, a message by .sent, what appeared on screen by .appears, each with what it received', () => {
    const target = (expression: string) => ({ expression, parameter: expression.split('.').at(-1)!, isOperation: false });
    expect(definitionSource({ keyword: 'Then', operation: 'requested', pattern: 'access is granted', slots: [], target: target('profiles.addDefaultAddress') }, STYLE).text).toContain(').requested(\n    profiles.addDefaultAddress,\n    (requests) => {');
    expect(definitionSource({ keyword: 'Then', operation: 'sent', pattern: 'a mail is sent', slots: [], target: target('mailbox') }, STYLE).text).toContain(').sent(\n    mailbox,\n    (messages) => {');
    expect(definitionSource({ keyword: 'Then', operation: 'appears', pattern: 'a toast appears', slots: [], target: target('Layout.toasts') }, STYLE).text).toContain(').appears(\n    Layout.toasts,\n    (shown) => {');
    expect(definitionSource({ keyword: 'Then', operation: 'disappears', pattern: 'the toast goes', slots: [], target: target('Layout.toasts') }, STYLE).text).toContain(').disappears(\n    Layout.toasts,\n    (gone) => {');
  });

  it('reads what a page element shows at the check by .shown, the callback named after the element', () => {
    const lines = { expression: 'CartPage.lines', parameter: 'lines', isOperation: false };
    expect(definitionSource({ keyword: 'Then', operation: 'shown', pattern: 'the cart lists its lines', slots: [], target: lines }, STYLE).text).toContain(').shown(\n    CartPage.lines,\n    (lines) => {');
    expect(definitionSource({ keyword: 'Then', operation: 'shown', callback: false, budget: 'within', duration: '5s', pattern: 'the cart is shown', slots: [], target: lines }, STYLE).text).toContain(").shown(\n    CartPage.lines,\n    within('5s'),\n);");
    expect(definitionSource({ keyword: 'Then', operation: 'shown', absent: true, budget: 'immediately', pattern: 'the cart is empty', slots: [], target: lines }, STYLE).text).toContain(').not.shown(\n    CartPage.lines,\n    immediately(),\n);');
  });

  // An absence says when it is read and checks nothing more: no callback.
  it('writes an absence with its negation and when to read it, without a callback', () => {
    const table = { expression: 'shippingDb.tables.shipment', parameter: 'shipment', isOperation: false };
    const now = definitionSource({ keyword: 'Then', operation: 'createdIn', absent: true, budget: 'immediately', pattern: 'no shipment is created', slots: [], target: table }, STYLE);
    expect(now.text).toBe("Then.Fact(\n    'no shipment is created',\n).not.createdIn(\n    shippingDb.tables.shipment,\n    immediately(),\n);");
    const later = definitionSource({ keyword: 'Then', operation: 'requested', absent: true, budget: 'throughout', pattern: 'no access is granted', slots: [], target: { expression: 'profiles.addDefaultAddress', parameter: 'addDefaultAddress', isOperation: false } }, STYLE);
    expect(later.text).toContain(").not.requested(\n    profiles.addDefaultAddress,\n    throughout('3s'),\n);");
  });

  it('negates each verb by .not before it', () => {
    const target = { expression: 'x', parameter: 'x', isOperation: false };
    const negation = (operation: 'createdIn' | 'updatedIn' | 'removedFrom' | 'requested' | 'sent' | 'appears' | 'disappears' | 'shown') =>
      /\)\.([\w.]+)\(/.exec(definitionSource({ keyword: 'Then', operation, absent: true, budget: 'immediately', pattern: 'p', slots: [], target }, STYLE).text)?.[1];
    expect((['createdIn', 'updatedIn', 'removedFrom', 'requested', 'sent', 'appears', 'disappears', 'shown'] as const).map(negation)).toEqual([
      'not.createdIn',
      'not.updatedIn',
      'not.removedFrom',
      'not.requested',
      'not.sent',
      'not.appears',
      'not.disappears',
      'not.shown',
    ]);
  });

  it('reads what is not there in a system by a function of the step, the cursor in it, and verifies that it read nothing', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'holdsIn', absent: true, pattern: 'the order {id:string} is gone', slots: [{ name: 'id', type: 'string', value: 'o-1' }], target: { expression: 'ordersDb', parameter: 'ordersDb', isOperation: false } }, STYLE);
    expect(marked(source)).toBe("Then.Fact(\n    'the order {id:string} is gone',\n).holdsIn(\n    ordersDb,\n    (ordersDb, { id }) => {\n        |\n    },\n    (read, { id }) => {\n        // read.should.beEmpty() passes when the reading returned no row.\n        \n    },\n);");
  });

  it('reads what is not there in a system over a window before its reading', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'holdsIn', absent: true, budget: 'throughout', duration: '3s', pattern: 'no order is kept', slots: [], target: { expression: 'ordersDb', parameter: 'ordersDb', isOperation: false } }, STYLE);
    expect(marked(source)).toBe("Then.Fact(\n    'no order is kept',\n).holdsIn(\n    ordersDb,\n    throughout('3s'),\n    (ordersDb) => {\n        |\n    },\n    (read) => {\n        // read.should.beEmpty() passes when the reading returned no row.\n        \n    },\n);");
  });

  it('verifies that the browser keeps nothing under a key, and leaves to write which rows a store, the route, the storage or the cookies do not hold', () => {
    const absence = (expression: string, heldIn: 'key' | 'rows') =>
      definitionSource({ keyword: 'Then', operation: 'holdsIn', absent: true, heldIn, pattern: 'the cart is not kept', slots: [{ name: 'sku', type: 'string', value: 'MUG' }], target: { expression, parameter: expression.split('.').at(-1)!, isOperation: false } }, STYLE);
    expect(marked(absence('shopStorage.keys.cart', 'key'))).toBe("Then.Fact(\n    'the cart is not kept',\n).holdsIn(\n    shopStorage.keys.cart,\n    (cart) => cart.should.beAbsent(),\n);|");
    expect(absence('cartDb.stores.lines', 'rows').text).toContain(').holdsIn(\n    cartDb.stores.lines,\n    (lines, { sku }) => lines.where({  }).should.beEmpty(),\n);');
    expect(absence('Browser.route', 'rows').text).toContain(').holdsIn(\n    Browser.route,\n    (route, { sku }) => route.where({  }).should.beEmpty(),\n);');
    expect(absence('Browser.localStorage', 'rows').text).toContain(').holdsIn(\n    Browser.localStorage,\n    (localStorage, { sku }) => localStorage.where({  }).should.beEmpty(),\n);');
    expect(absence('Browser.cookies', 'rows').text).toContain(').holdsIn(\n    Browser.cookies,\n    (cookies, { sku }) => cookies.where({  }).should.beEmpty(),\n);');
  });

  it('reads by .holdsIn without a callback asked for that something is there, or that nothing is', () => {
    const holding = (absent: boolean) =>
      definitionSource({ keyword: 'Then', operation: 'holdsIn', callback: false, heldIn: 'rows', ...(absent ? { absent } : {}), pattern: 'the route is the cart', slots: [], target: { expression: 'Browser.route', parameter: 'route', isOperation: false } }, STYLE).text;
    expect(holding(false)).toContain(').holdsIn(\n    Browser.route,\n    (route) => route.should.haveAtLeast(1),\n)');
    expect(holding(true)).toContain(').holdsIn(\n    Browser.route,\n    (route) => route.should.beEmpty(),\n)');
  });

  it('reads what holds in a system by a function of the step, the cursor in it, the check of what it read left to write', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'holdsIn', pattern: 'the order {id:string} is still open', slots: [{ name: 'id', type: 'string', value: 'o-1' }], target: { expression: 'ordersDb', parameter: 'ordersDb', isOperation: false } }, STYLE);
    expect(marked(source)).toBe("Then.Fact(\n    'the order {id:string} is still open',\n).holdsIn(\n    ordersDb,\n    (ordersDb, { id }) => {\n        |\n    },\n    (read, { id }) => {\n        \n    },\n);");
  });

  it('hands what the browser keeps under a key to one callback, its body left to write', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'holdsIn', heldIn: 'key', budget: 'within', duration: '5s', pattern: 'the cart still keeps {sku:string}', slots: [{ name: 'sku', type: 'string', value: 'MUG' }], target: { expression: 'shopStorage.keys.cart', parameter: 'cart', isOperation: false } }, STYLE);
    expect(marked(source)).toBe("Then.Fact(\n    'the cart still keeps {sku:string}',\n).holdsIn(\n    shopStorage.keys.cart,\n    within('5s'),\n    (cart, { sku }) => {\n        |\n    },\n);");
  });

  it('guides the check of what appeared by the verb that finds one occurrence among those read', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'appears', callback: true, pattern: 'a toast says the order is placed', slots: [], target: { expression: 'Layout.toasts', parameter: 'toasts', isOperation: false } }, STYLE);
    expect(marked(source)).toContain('(shown) => {\n        // shown.should.contain({ … }) passes when one of them has these values.\n        |\n    },');
  });

  it('names in .of the use case a Result is known to read, the cursor in the check left to write', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'Result', resultOf: 'listOrders', pattern: 'the {actor} sees {count:int} orders', slots: [{ name: 'actor', type: 'actor', value: 'customer' }, { name: 'count', type: 'int', value: '2' }] }, STYLE);
    expect(marked(source)).toBe("Then.Result(\n    'the {actor} sees {count:int} orders',\n).of(listOrders, (result, { actor, count }) => {\n    |\n});");
  });

  it('leaves in .of an empty list for the use case no scenario tells, the cursor there, and gives its callback the result then the named slots', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'Result', pattern: 'the {actor} sees {count:int} orders', slots: [{ name: 'actor', type: 'actor', value: 'customer' }, { name: 'count', type: 'int', value: '2' }] }, STYLE);
    expect(marked(source)).toBe("Then.Result(\n    'the {actor} sees {count:int} orders',\n).of([|], (result, { actor, count }) => {\n    \n});");
  });
});

describe('writing a new definition into its file', () => {
  const generated = { text: 'Given.Fact();', cursor: 11 };

  it('places a Given after the last Given of the file, not at its end', () => {
    const source = "Given.Fact('a');\n\nGiven.Fact('b', (x) => {\n  f(')');\n});\n\nThen.State('c');\n";
    const written = insertDefinition(source, generated, [], 'Given');
    expect(written.text).toBe("Given.Fact('a');\n\nGiven.Fact('b', (x) => {\n  f(')');\n});\n\nGiven.Fact();\n\nThen.State('c');\n");
    expect(written.text.slice(written.cursor)).toBe(");\n\nThen.State('c');\n");
  });

  it('places the first Given of a file above its When and Then, their comment kept with them', () => {
    const source = "import x from 'y';\n\n// checks c\nThen.State('c');\n";
    expect(insertDefinition(source, generated, [], 'Given').text).toBe("import x from 'y';\n\nGiven.Fact();\n\n// checks c\nThen.State('c');\n");
  });

  it('places a Then after the last Then, below the Given', () => {
    const source = "Given.Fact('a');\n\nThen.State('c');\n\nhelper();\n";
    expect(insertDefinition(source, { text: 'Then.X();', cursor: 7 }, [], 'Then').text).toBe("Given.Fact('a');\n\nThen.State('c');\n\nThen.X();\n\nhelper();\n");
  });

  it('places a Then after a last Then that checks an absence, the whole of its chain kept above', () => {
    const source = "Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately());\n\nhelper();\n";
    expect(insertDefinition(source, { text: 'Then.X();', cursor: 7 }, [], 'Then').text).toBe(
      "Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately());\n\nThen.X();\n\nhelper();\n",
    );
  });

  it('places a Then after an absence written over several lines', () => {
    const source = "Then.Fact('no mail leaves')\n  .not.sent(\n    Mail.outbox,\n    immediately(),\n  );\n";
    expect(insertDefinition(source, { text: 'Then.X();', cursor: 7 }, [], 'Then').text).toBe(`${source}\nThen.X();\n`);
  });

  describe('after a last Then that holds comments', () => {
    const next = { text: 'Then.X();', cursor: 7 };
    const afterWhole = (source: string) => expect(insertDefinition(source, next, [], 'Then').text).toBe(`${source}\nThen.X();\n`);

    it('keeps a line comment written inside its chain', () => {
      afterWhole("Then.Fact('no mail leaves')\n  // nothing may leave\n  .not.sent(Mail.outbox, immediately());\n");
    });

    it('keeps a block comment written inside its chain', () => {
      afterWhole("Then.Fact('no mail leaves') /* nothing */ .not.sent(Mail.outbox, immediately());\n");
    });

    it('takes a parenthesis written in a comment of its callback for text', () => {
      afterWhole("Then.Fact('a mail leaves').sent(Mail.outbox, (mails) => {\n  // 1) the confirmations only\n  return mails;\n});\n");
    });

    it('takes an apostrophe written in a comment of its callback for text', () => {
      afterWhole("Then.Fact('a').sent(Mail.outbox);\n\nThen.Fact('b').sent(Mail.outbox, (mails) => {\n  // don't count the reminders\n  return mails;\n});\n");
    });

    it('takes a comment that only looks like one inside a string for text', () => {
      afterWhole("Then.Fact('the link is https://shop.test/a').sent(Mail.outbox);\n");
    });

    it('leaves the comment that ends its line on that line', () => {
      afterWhole("Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately()); // nothing leaves\n");
    });

    it('stays out of a block comment that opens on its line and closes further down', () => {
      const source = "Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately()); /* nothing\n leaves */\n";
      expect(insertDefinition(source, next, [], 'Then').text).toBe("Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately());\n\nThen.X(); /* nothing\n leaves */\n");
    });

    it('leaves the block comments closed on its line there, a line comment after them too', () => {
      afterWhole("Then.Fact('no mail leaves').not.sent(Mail.outbox, immediately()); /* a */ /* b */ // c\n");
    });

    it('does not read a commented-out definition as the last one', () => {
      const source = "Then.Fact('a').sent(Mail.outbox);\n\n/*\nThen.Fact('b').sent(Mail.outbox);\n*/\n";
      expect(insertDefinition(source, next, [], 'Then').text).toBe("Then.Fact('a').sent(Mail.outbox);\n\nThen.X();\n\n/*\nThen.Fact('b').sent(Mail.outbox);\n*/\n");
    });
  });

  it('places a Then after a last Then whose check names the type of what it reads', () => {
    const source = "Then.Fact('no mail leaves').not.sent<Map<string, Mail>>(Mail.outbox, immediately());\n";
    expect(insertDefinition(source, { text: 'Then.X();', cursor: 7 }, [], 'Then').text).toBe(`${source}\nThen.X();\n`);
  });

  it('writes the line endings of the file, the cursor where the definition asks it', () => {
    const source = "Given.Fact('a');\r\n\r\nThen.State('c');\r\n";
    const written = insertDefinition(source, { text: 'Then.Result(\n  () => {},\n);', cursor: 22 }, [], 'Then');
    expect(written.text).toBe("Given.Fact('a');\r\n\r\nThen.State('c');\r\n\r\nThen.Result(\r\n  () => {},\r\n);\r\n");
    expect(written.text.slice(written.cursor)).toBe('},\r\n);\r\n');
  });

  it('appends it after a blank line to a file without definitions, its names joined to the imports of the same module', () => {
    const source = "import { Then } from '@semantic-cucumber/cucumber';\n\nhelper();\n";
    const written = insertDefinition(source, generated, [{ name: 'Given', specifier: '@semantic-cucumber/cucumber' }], 'Given');
    expect(written.text).toBe("import { Given, Then } from '@semantic-cucumber/cucumber';\n\nhelper();\n\nGiven.Fact();\n");
    expect(written.text.slice(written.cursor)).toBe(');\n');
  });

  it('adds a relative import below the packages, a package import above the relative ones', () => {
    const source = "import { helper } from './helper';\n\nhelper();\n";
    const written = insertDefinition(source, generated, [{ name: 'Given', specifier: '@semantic-cucumber/cucumber' }, { name: 'carrier', specifier: '../semantics/systems/carrier' }], 'Given');
    expect(written.text.split('\n').slice(0, 4)).toEqual(["import { Given } from '@semantic-cucumber/cucumber';", '', "import { carrier } from '../semantics/systems/carrier';", "import { helper } from './helper';"]);
  });

  it('imports nothing twice, whatever the path a name is already imported through', () => {
    const source = "import { carrier } from '../semantics';\n";
    expect(insertDefinition(source, generated, [{ name: 'carrier', specifier: '../semantics/systems/carrier' }], 'Given').text).toBe("import { carrier } from '../semantics';\n\nGiven.Fact();\n");
  });

  it('starts an empty file with its imports', () => {
    expect(insertDefinition('', generated, [{ name: 'Given', specifier: '@semantic-cucumber/cucumber' }], 'Given').text).toBe("import { Given } from '@semantic-cucumber/cucumber';\n\nGiven.Fact();\n");
  });
});

describe('a definition written in the line endings of its file', () => {
  it('takes Windows line endings in a file that has them, its cursor moved with them', () => {
    const written = inLineEndingsOf("a();\r\n", { text: 'Then.Result(\n  () => {},\n);', cursor: 22 });
    expect(written.text).toBe('Then.Result(\r\n  () => {},\r\n);');
    expect(written.text.slice(written.cursor)).toBe('},\r\n);');
  });

  it('leaves alone the Windows line endings of a body taken from the file', () => {
    const written = inLineEndingsOf("a();\r\n", { text: 'Then.Result(\n).forLegacyScenarios(() => {\r\n  check();\r\n});', cursor: 12 });
    expect(written.text).toBe('Then.Result(\r\n).forLegacyScenarios(() => {\r\n  check();\r\n});');
    expect(written.text.slice(written.cursor)).toBe('\r\n).forLegacyScenarios(() => {\r\n  check();\r\n});');
  });

  it('stays as generated in a file of line feeds', () => {
    const generated = { text: 'Then.Result(\n  () => {},\n);', cursor: 22 };
    expect(inLineEndingsOf('a();\n', generated)).toEqual(generated);
  });
});

describe('a phrase written as a string of the code', () => {
  it('writes a line break a value of the step holds as the code reads one, never as a break of the string', () => {
    const source = definitionSource({ keyword: 'Then', operation: 'Result', pattern: 'the note a\nb is kept', slots: [] }, STYLE);

    expect(source.text).toContain("'the note a\\nb is kept'");
  });
});

describe('the code of a new When', () => {
  it('writes a When of gestures with a gesture left to complete, which does not compile yet', () => {
    const source = definitionSource({ keyword: 'When', operation: 'ActorInteractsWithUI', pattern: 'a {actor} opens the menu', slots: [{ name: 'actor', type: 'actor', value: 'merchandiser' }] }, STYLE);
    expect(marked(source)).toBe("When.ActorInteractsWithUI(\n    'a {actor} opens the menu',\n    ({ actor }) => actor.click(|),\n);");
  });

  it('has the actor perform the action picked, the cursor where its parameters go', () => {
    const source = definitionSource({ keyword: 'When', operation: 'ActorPerforms', pattern: 'a {actor} cancels the order {order:string}', slots: [{ name: 'actor', type: 'actor', value: 'merchandiser' }, { name: 'order', type: 'string', value: '42' }], action: 'cancelOrder' }, STYLE);
    expect(marked(source)).toBe("When.ActorPerforms(\n    'a {actor} cancels the order {order:string}',\n    ({ actor, order }) => actor.performs(cancelOrder|),\n);");
  });

  it('opens the object of what the use case needs, the cursor in it, and guesses none of its keys: the compiler names each one missing', () => {
    const base = { keyword: 'When', operation: 'ActorPerforms', pattern: 'a {actor} orders {value:string}', slots: [{ name: 'actor', type: 'actor', value: 'customer' }, { name: 'value', type: 'string', value: 'mug' }], action: 'placeOrder' } as const;

    expect(marked(definitionSource({ ...base, actionTakesInput: true }, STYLE))).toContain('({ actor, value }) => actor.performs(placeOrder, {|}),');
    expect(marked(definitionSource({ ...base, actionTrigger: 'legacy', actionTakesInput: true }, STYLE))).toContain("({ actor, value }) => actor.performs(placeOrder.by('legacy'), {|}),");
  });

  it('passes nothing to a use case that needs nothing, through the trigger picked', () => {
    const base = { keyword: 'When', operation: 'ActorPerforms', pattern: 'a {actor} lists the orders', slots: [{ name: 'actor', type: 'actor', value: 'customer' }], action: 'listOrders' } as const;

    expect(marked(definitionSource({ ...base, actionTakesInput: false }, STYLE))).toContain('({ actor }) => actor.performs(listOrders|),');
    expect(marked(definitionSource({ ...base, actionTrigger: 'legacy' }, STYLE))).toContain("({ actor }) => actor.performs(listOrders.by('legacy')|),");
  });

  it('leaves the action to write when none was picked', () => {
    const source = definitionSource({ keyword: 'When', operation: 'ActorPerforms', pattern: 'a {actor} waits', slots: [{ name: 'actor', type: 'actor', value: 'merchandiser' }] }, STYLE);
    expect(source.text.slice(source.cursor)).toBe('),\n);');
    expect(source.text).toContain('actor.performs()');
  });

  it('delivers the event picked, its DocString as the message: nothing is left to write', () => {
    const source = definitionSource({ keyword: 'When', operation: 'MessageReceived', pattern: 'a product stock update is emitted:', slots: [], withDocString: true, event: 'stockUpdated' }, STYLE);
    expect(marked(source)).toBe("When.MessageReceived(\n    'a product stock update is emitted:',\n    (incoming, { docString }) => incoming.deliver(stockUpdated, docString),\n);|");
  });

  it('leaves the message to write after the event picked when the step has no DocString', () => {
    const source = definitionSource({ keyword: 'When', operation: 'MessageReceived', pattern: 'a warehouse goes offline', slots: [], withDocString: false, event: 'warehouseOffline' }, STYLE);
    expect(marked(source)).toContain('    (incoming) => incoming.deliver(warehouseOffline, |),');
  });

  it('leaves the event to write when none is picked yet', () => {
    const source = definitionSource({ keyword: 'When', operation: 'MessageReceived', pattern: 'a warehouse goes offline', slots: [], withDocString: true }, STYLE);
    expect(marked(source)).toContain('    (incoming, { docString }) => incoming.deliver(|, docString),');
  });
});

describe('who acts in a new When', () => {
  it('is one of the actor types the step names, in its order', () => {
    expect(actorTypesNamedIn('a merchandiser closes every ongoing shipment of a customer', ['merchandiser', 'customer', 'courier'])).toEqual(['merchandiser', 'customer']);
    expect(actorTypesNamedIn('Marie lists the orders', ['merchandiser', 'customer', 'courier'])).toEqual([]);
  });

  it('takes the actor picked as the slot of its type, the other type left as text', () => {
    expect(phrasePattern(inferPhrase('a merchandiser closes every ongoing shipment of a customer', ['customer']))).toBe('a merchandiser closes every ongoing shipment of a {customer}');
  });
});

describe('the code of a migrated definition', () => {
  it('chains the plain body as it was written, played by the scenarios not yet all semantic', () => {
    const generated = definitionSource(
      { keyword: 'Then', operation: 'Result', pattern: 'the order {order:string} has no owner', slots: [], legacyBody: 'async (orderId: string) => {\n    await expectNoOwner(orderId);\n}' },
      STYLE,
    );
    expect(generated.text).toBe("Then.Result(\n    'the order {order:string} has no owner',\n).of([], (result) => {\n    \n}).forLegacyScenarios(async (orderId: string) => {\n    await expectNoOwner(orderId);\n});");
    expect(generated.cursor).toBe(definitionSource({ keyword: 'Then', operation: 'Result', pattern: 'the order {order:string} has no owner', slots: [] }, STYLE).cursor);
  });
});
