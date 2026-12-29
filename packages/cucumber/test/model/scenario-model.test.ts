import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../src/vocabulary/scenario-identity';
import { actorContextOf, buildModels, operationFamily } from '../../src/model/scenario-model';
import type { SystemFamily } from '../../src/analysis/declarations/families';
import type { StepDeclaration } from '../../src/analysis/declarations/step-declarations';
import type { StepOccurrence } from '../../src/analysis/sources/feature-corpus';

const mailer: SystemFamily = {
  variable: 'mailbox',
  system: 'mail:outbox',
  family: 'mail',
  label: 'Mail',
  icon: '✉️',
  outbound: true,
};

describe('operationFamily', () => {
  // Sending mail is still an HTTP call, but its system is a mailer: the operation gets ✉️, not the generic ↗.
  it('inherits the system family when their names agree', () => {
    expect(operationFamily('mail:outbox', [mailer])).toEqual({ family: 'mail', icon: '✉️' });
  });

  it('falls back to partner when no family system matches', () => {
    expect(operationFamily('customer-profiles', [mailer])).toEqual({ family: 'partner', icon: '↗' });
  });
});

describe('buildModels — HttpStatus carries the outcome', () => {
  const declaration: StepDeclaration = {
    pattern: 'the {actor} receives {int}',
    source: 'the {actor} receives {int}',
    role: 'outcome',
    operation: 'HttpStatus',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = {
    text: 'the service receives 403',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };

  it('records the captured number as an outcome', () => {
    const [model] = buildModels([declaration], [occurrence], [], ['service']);
    expect(model?.outcomes).toContain('403');
  });

  it('is the only phrase to record one: another placeholder named outcome is plain data', () => {
    const told: StepDeclaration = { ...declaration, pattern: 'the {actor} is told the stock is {outcome}', source: 'the {actor} is told the stock is {outcome}', operation: 'Result' };
    const [model] = buildModels([told], [{ ...occurrence, text: 'the service is told the stock is RESERVED' }], [], ['service']);
    expect(model?.outcomes).toEqual([]);
  });
});

describe('buildModels — a Then names an action column', () => {
  const declaration: StepDeclaration = {
    pattern: '(a ){actor} created a shipment with action {action:string}',
    source: '(a ){actor} created a shipment with action {action:string}',
    role: 'outcome',
    operation: 'Fact',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = {
    text: 'a customer created a shipment with action "STOCK_RESERVED"',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };

  it('reads the value checked by a Then as data, never as an action the scenario plays', () => {
    const [model] = buildModels([declaration], [occurrence], [], ['customer']);
    expect(model?.actions).toEqual([]);
  });
});

describe('buildModels — the identity of a scenario', () => {
  // Two `Rule:` of one file may hold scenarios of the same name: each is still a scenario.
  it('keeps two homonymous scenarios of one file as two models', () => {
    const occurrenceAt = (line: number): StepOccurrence => ({
      text: 'a step',
      role: 'context',
      feature: 'f.feature',
      scenario: 'Same name',
      line: line + 1,
      scenarioLine: line,
      key: scenarioKey('f.feature', line, 'Same name'),
    });

    const models = buildModels([], [occurrenceAt(15), occurrenceAt(66)], [], []);

    expect(models.map((model) => [model.key, model.line])).toEqual([
      ['f.feature:15|Same name', 15],
      ['f.feature:66|Same name', 66],
    ]);
  });
});

describe('buildModels — MessageReceived carries the received event', () => {
  const declaration: StepDeclaration = {
    pattern: 'a carrier is assigned',
    source: 'a carrier is assigned',
    role: 'action',
    operation: 'MessageReceived',
    receives: 'carrierAssigned',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = {
    text: 'a carrier is assigned',
    role: 'action',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const events = [
    { name: 'carrierAssigned', id: 'CarrierAssignedEvent', topic: 'shipping', domain: 'shipping', line: 1 },
  ];

  it('links the published constant to the declared id', () => {
    const [model] = buildModels(
      [declaration],
      [occurrence],
      [],
      [],
      [],
      [],
      [],
      [],
      new Map(),
      [],
      events,
    );
    expect(model?.events).toContain('CarrierAssignedEvent');
  });
});

describe('buildModels — a scenario of an event tests the use case its tag names', () => {
  const declaration: StepDeclaration = {
    pattern: 'inventory confirms an order:',
    source: 'inventory confirms an order:',
    role: 'action',
    operation: 'MessageReceived',
    receives: 'orderConfirmed',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence = (useCaseTag?: StepOccurrence['useCaseTag']): StepOccurrence => ({
    text: 'inventory confirms an order:',
    role: 'action',
    feature: 'f.feature',
    scenario: 's',
    line: 4,
    scenarioLine: 3,
    key: scenarioKey('f.feature', 3, 's'),
    ...(useCaseTag === undefined ? {} : { useCaseTag }),
  });
  const events = [
    { name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', line: 1 },
    { name: 'orderCancelled', id: 'OrderCancelled', topic: 'orders', line: 2 },
  ];
  const tellCustomer = { name: 'tellCustomer', description: 'Tell the customer', routes: [], message: 'orderConfirmed', domain: 'notification' };
  const prepareShipment = { name: 'prepareShipment', description: 'Prepare the shipment', routes: [], message: 'orderConfirmed', domain: 'shipping' };
  const stopShipment = { name: 'stopShipment', description: 'Stop the shipment', routes: [], message: 'orderCancelled', domain: 'shipping' };
  const modelOf = (tag: StepOccurrence['useCaseTag'], actions: readonly typeof tellCustomer[] = [tellCustomer, prepareShipment, stopShipment]) =>
    buildModels([declaration], [occurrence(tag)], [], [], actions, [], [], [], new Map(), [], events)[0];

  it('attributes the scenario to the use case its tag names, played by no actor', () => {
    const model = modelOf({ kind: 'named', name: 'tellCustomer', line: 1 });

    expect(model?.events).toEqual(['OrderConfirmed']);
    expect(model?.actions).toEqual(['Tell the customer']);
    expect(model?.performances).toEqual([]);
    expect(model?.triggered).toEqual(['Tell the customer']);
    expect(model?.useCaseRefusal).toBeUndefined();
  });

  it('finds a use case by its qualified name', () => {
    expect(modelOf({ kind: 'named', name: 'shipping.prepareShipment', line: 1 })?.triggered).toEqual(['Prepare the shipment']);
  });

  it('refuses a scenario without a tag, naming the use cases its event triggers', () => {
    const model = modelOf(undefined);

    expect(model?.triggered).toEqual([]);
    expect(model?.events).toEqual(['OrderConfirmed']);
    expect(model?.useCaseRefusal).toEqual({ cause: 'missing', line: 3, written: [], candidates: ['prepareShipment', 'tellCustomer'] });
  });

  it('refuses two use cases named at one level', () => {
    expect(modelOf({ kind: 'conflict', names: ['prepareShipment', 'tellCustomer'], line: 2 })?.useCaseRefusal).toEqual({
      cause: 'conflict',
      line: 2,
      written: ['prepareShipment', 'tellCustomer'],
      candidates: ['prepareShipment', 'tellCustomer'],
    });
  });

  it('refuses a name no use case has', () => {
    expect(modelOf({ kind: 'named', name: 'tellCustomr', line: 1 })?.useCaseRefusal).toEqual({
      cause: 'unknown',
      line: 1,
      written: ['tellCustomr'],
      candidates: ['prepareShipment', 'tellCustomer'],
    });
  });

  it('refuses a use case the event of the When does not trigger', () => {
    expect(modelOf({ kind: 'named', name: 'stopShipment', line: 1 })?.useCaseRefusal).toEqual({
      cause: 'notTriggered',
      line: 1,
      written: ['stopShipment'],
      candidates: ['prepareShipment', 'tellCustomer'],
    });
  });

  it('refuses a name two domains hold, offering both qualified', () => {
    const twice = { ...tellCustomer, name: 'prepareShipment', domain: 'notification' };

    expect(modelOf({ kind: 'named', name: 'prepareShipment', line: 1 }, [twice, prepareShipment])?.useCaseRefusal).toEqual({
      cause: 'ambiguous',
      line: 1,
      written: ['prepareShipment'],
      candidates: ['notification.prepareShipment', 'shipping.prepareShipment'],
    });
  });

  it('names the event’s use cases qualified when their name is in two domains', () => {
    const twice = { ...tellCustomer, name: 'prepareShipment', domain: 'notification' };

    expect(modelOf(undefined, [twice, prepareShipment])?.useCaseRefusal?.candidates).toEqual([
      'notification.prepareShipment',
      'shipping.prepareShipment',
    ]);
  });

  it('asks nothing of a scenario without an event', () => {
    const plain: StepDeclaration = { ...declaration, operation: 'ActorPerforms', pattern: 'the {actor} reads', source: 'the {actor} reads' };
    const [model] = buildModels([plain], [{ ...occurrence(undefined), text: 'the {actor} reads' }], [], [], [], [], [], [], new Map(), [], events);

    expect(model?.useCaseRefusal).toBeUndefined();
  });
});

describe('buildModels — Then.State on an unclassified system', () => {
  const declaration: StepDeclaration = {
    pattern: 'the products with orderId {orderId:word} are cached',
    source: 'the products with orderId {orderId:word} are cached',
    role: 'outcome',
    operation: 'State',
    observes: 'stockCache',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = {
    text: 'the products with orderId o1 are cached',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };

  // Without this, the cache of an event reaction (a system without family) would stay invisible.
  it('records the asserted state as an output', () => {
    const [model] = buildModels(
      [declaration],
      [occurrence],
      [],
      [],
      [],
      [],
      [],
      [],
      new Map(),
      [],
      [],
    );
    expect((model?.stateChanges ?? []).map((s) => s.system)).toContain('stockCache');
  });
});

describe('buildModels — the use case a phrase plays by its name', () => {
  const occurrenceOf = (text: string, line: number): StepOccurrence => ({ text, role: 'action', feature: 'f.feature', scenario: 's', line, scenarioLine: 1, key: scenarioKey('f.feature', 1, 's') });
  const performing = (pattern: string, performs: string, line: number): StepDeclaration => ({ pattern, source: pattern, role: 'action', operation: 'ActorPerforms', performs, file: 'steps.ts', line });
  const openWebform = { name: 'openWebform', description: 'Open the B2B webform', routes: [], domain: 'ordering' };
  const payInstalment = { name: 'payInstalment', description: 'Pay instalment 2/3?', routes: [], domain: 'ordering' };

  it('keeps its description as declared, a digit, a slash or a question mark in it included, and two such use cases apart', () => {
    const [model] = buildModels(
      [performing('the customer opens the webform', 'openWebform', 1), performing('the customer pays the instalment', 'payInstalment', 2)],
      [occurrenceOf('the customer opens the webform', 1), occurrenceOf('the customer pays the instalment', 2)],
      [],
      ['customer'],
      [openWebform, payInstalment],
    );

    expect(model?.actions).toEqual(['Open the B2B webform', 'Pay instalment 2/3?']);
  });

  it('still groups the raw route a phrase names by the identifiers it holds', () => {
    const raw: StepDeclaration = { pattern: 'the {actor} calls {verb} {action}', source: 'the {actor} calls {verb} {action}', role: 'action', operation: 'ActorPerforms', file: 'steps.ts', line: 1 };
    const [model] = buildModels([raw], [occurrenceOf('the customer calls GET /v1/orders/o-12?limit=2', 1)], [], ['customer']);

    expect(model?.actions).toEqual(['GET /v1/orders/:id']);
  });
});

describe('buildModels — absence assertions', () => {
  const occurrence: StepOccurrence = {
    text: 'no mail is sent',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const base: StepDeclaration = {
    pattern: 'no mail is sent',
    source: 'no mail is sent',
    role: 'outcome',
    operation: 'Fact',
    observes: 'mailbox',
    file: 'steps.ts',
    line: 1,
  };

  it('records no write for an absence observation', () => {
    const [model] = buildModels([{ ...base, absent: true }], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.writes).toEqual([]);
  });

  it('records the checked absence on its own axis', () => {
    const [model] = buildModels([{ ...base, absent: true }], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.absences).toEqual([{ system: 'mail:outbox', label: 'no mail is sent', family: 'mail', icon: '✉️' }]);
  });

  it('names a partner checked never called whole by its declared system, not by its variable', () => {
    const bindings = [{ variable: 'inventory', system: 'inventory:reservations', backend: 'inventory', view: 'reservations', operations: {} }];
    const neverCalled = { ...base, pattern: 'inventory is never called', observes: 'inventory', absent: true };
    const [model] = buildModels([neverCalled], [{ ...occurrence, text: 'inventory is never called' }], [], [], [], [], bindings, []);

    expect(model?.absences?.map((absence) => absence.system)).toEqual(['inventory:reservations']);
  });

  it('records the generic write for a presence observation', () => {
    const [model] = buildModels([base], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.writes.map((w) => w.system)).toEqual(['mail:outbox']);
  });

  it('attaches the observed system to the phrase, with its family', () => {
    const [model] = buildModels([base], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'mail:outbox', family: 'mail', reading: 'change' }]);
  });

  it('keeps the line of each step, where the report points a step to complete', () => {
    const [model] = buildModels([base], [{ ...occurrence, line: 7 }], [], [], [], [], [], [mailer]);
    expect(model?.gherkin?.[0]?.line).toBe(7);
  });

  it('keeps on a step the use case its body performs and the refusal it expects, which judge a front scenario', () => {
    const performing = { ...base, pattern: 'the customer places the order', source: 'the customer places the order', role: 'action' as const, operation: 'ActorPerforms' as const, observes: undefined, performs: 'placeOrder' };
    const refusing = { ...base, pattern: 'the visitor cannot order', source: 'the visitor cannot order', operation: 'Result' as const, observes: undefined, expectsRefusal: true as const };
    const [model] = buildModels(
      [performing, refusing],
      [{ ...occurrence, text: 'the customer places the order', role: 'action' }, { ...occurrence, text: 'the visitor cannot order', line: 2 }],
      [], [], [], [], [], [],
    );

    expect(model?.gherkin?.map((step) => [step.performs, step.expectsRefusal])).toEqual([['placeOrder', undefined], [undefined, true]]);
  });

  it('keeps on a step the business refusal it declares', () => {
    const refused = { ...base, pattern: 'the cancellation is refused', source: 'the cancellation is refused', operation: 'Fact' as const, observes: undefined, businessRefusal: true as const };
    const [model] = buildModels([refused], [{ ...occurrence, text: 'the cancellation is refused' }], [], [], [], [], [], []);

    expect(model?.gherkin?.map((step) => [step.businessRefusal, step.expectsRefusal])).toEqual([[true, undefined]]);
  });

  it('keeps the keyword of each step as written, for the report to show the steps as the file does (d15)', () => {
    const [model] = buildModels([base], [{ ...occurrence, keyword: 'But' }], [], [], [], [], [], [mailer]);
    expect(model?.gherkin?.[0]?.keyword).toBe('But');
  });

  it('names the primitive behind a semantic step, for a tool that mutates the suite by kind of step', () => {
    const [model] = buildModels([base], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.gherkin?.[0]?.operation).toBe('Fact');
  });

  it('marks the system of a checked absence as absent', () => {
    const [model] = buildModels([{ ...base, absent: true }], [occurrence], [], [], [], [], [], [mailer]);
    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'mail:outbox', family: 'mail', absent: true }]);
  });

  it('shows one icon for an operation both mocked and observed', () => {
    const occ: StepOccurrence = {
      text: 'the carrier is assigned to an order',
      role: 'context',
      feature: 'f.feature',
      scenario: 's',
      line: 1,
      scenarioLine: 1,
      key: scenarioKey('f.feature', 1, 's'),
    };
    const decl: StepDeclaration = {
      pattern: 'the carrier is assigned to an order',
      source: '',
      role: 'context',
      operation: 'Fact',
      observes: 'deliveryAddresses.readOrdersForCarriers',
      deps: [{ op: 'deliveryAddresses.readOrdersForCarriers', failing: false }],
      file: 'steps.ts',
      line: 1,
    };
    const [model] = buildModels([decl], [occ], [], [], [], [], [], []);
    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'deliveryAddresses.readOrdersForCarriers', family: 'partner' }]);
  });

  // The run names an uncalled stub by this key, and the report judges the dependency by it.
  it('gives a resolved dependency the runtime name of its stub', () => {
    const occ: StepOccurrence = {
      text: 'the user is known by email',
      role: 'context',
      feature: 'f.feature',
      scenario: 's',
      line: 1,
      scenarioLine: 1,
      key: scenarioKey('f.feature', 1, 's'),
    };
    const decl: StepDeclaration = {
      pattern: 'the user is known by email',
      source: '',
      role: 'context',
      operation: 'Fact',
      deps: [{ op: 'customers.customersByEmail', failing: false }],
      file: 'steps.ts',
      line: 1,
    };
    const operations = [{ name: 'findCustomersByEmail', description: 'Finds users by email', kind: 'query' as const }];
    const bindings = [{ variable: 'customers', system: 'shop:customers', view: 'customers', operations: { customersByEmail: 'findCustomersByEmail' } }];

    const [model] = buildModels([decl], [occ], [], [], [], operations, bindings, []);

    expect(model?.dependencies[0]?.key).toBe('shop:customers:customersByEmail');
    expect(model?.dependencies[0]?.kind).toBe('query');
  });

  it('names a partner a Given.Fact receives whole by its declared system, not by its variable', () => {
    const occ: StepOccurrence = {
      text: 'the merchandiser order has users',
      role: 'context',
      feature: 'f.feature',
      scenario: 's',
      line: 1,
      scenarioLine: 1,
      key: scenarioKey('f.feature', 1, 's'),
    };
    const decl: StepDeclaration = {
      pattern: 'the merchandiser order has users',
      source: '',
      role: 'context',
      operation: 'State',
      observes: 'addressApi',
      deps: [
        { op: 'addressApi.readMerchandiserOrder', failing: false },
        { op: 'addressApi.listMerchandiserOrderUsers', failing: false },
      ],
      file: 'steps.ts',
      line: 1,
    };
    const operations = [
      { name: 'readAMerchandiserOrder', description: 'Reads a merchandiser order', kind: 'query' as const },
      { name: 'listTheCustomersOfAMerchandiserOrder', description: 'Lists the users of a merchandiser order', kind: 'query' as const },
    ];
    const bindings = [
      { variable: 'addressApi', system: 'customers:addresses', backend: 'customers', view: 'addresses', operations: { readMerchandiserOrder: 'readAMerchandiserOrder', listMerchandiserOrderUsers: 'listTheCustomersOfAMerchandiserOrder' } },
    ];

    const [model] = buildModels([decl], [occ], [], [], [], operations, bindings, []);

    expect(new Set(model?.dependencies.map((dependency) => dependency.system))).toEqual(new Set(['customers:addresses']));
  });
});

describe('buildModels — a Then on a message of a push channel', () => {
  const liveChannel: SystemFamily = {
    variable: 'liveChannel',
    system: 'push:live',
    family: 'push',
    label: 'Real-time push',
    icon: '📡',
    outbound: true,
    messages: { shipped: 'order-shipped' },
  };
  const occurrence: StepOccurrence = {
    text: 'the customer is told live',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const sent = (observes: string): StepDeclaration => ({
    pattern: 'the customer is told live',
    source: 'the customer is told live',
    role: 'outcome',
    operation: 'Fact',
    observes,
    file: 'steps.ts',
    line: 1,
  });

  it('records the message as the operation of the write, named by its subject as the run names its journal', () => {
    const [model] = buildModels([sent('liveChannel.messages.shipped')], [occurrence], [], [], [], [], [], [liveChannel]);

    expect(model?.writes).toEqual([{ system: 'push:live', label: 'order-shipped', operation: 'order-shipped', family: 'push', icon: '📡' }]);
    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'push:live:order-shipped', family: 'push', reading: 'change' }]);
  });

  it('keeps the write at the channel level when the Then names the whole channel', () => {
    const [model] = buildModels([sent('liveChannel')], [occurrence], [], [], [], [], [], [liveChannel]);

    expect(model?.writes).toEqual([{ system: 'push:live', label: 'Real-time push', family: 'push', icon: '📡' }]);
  });

  it('records no write for a Given that sets the channel up, keeps its failure link and attaches the step to the channel', () => {
    const setUp: StepDeclaration = { ...sent('liveChannel'), pattern: 'Grace muted the live news', source: 'Grace muted the live news', role: 'context', operation: 'State' };
    const given: StepOccurrence = { ...occurrence, text: 'Grace muted the live news', role: 'context' };
    const [model] = buildModels([setUp], [given], [], [], [], [], [], [liveChannel]);

    expect(model?.writes).toEqual([]);
    expect(model?.dependencies.map((dependency) => dependency.system)).toEqual(['push:live']);
    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'push:live', family: 'push' }]);
  });

  it('keeps the write at the channel level when the subject of the message could not be read', () => {
    const [model] = buildModels([sent('liveChannel.messages.other')], [occurrence], [], [], [], [], [], [liveChannel]);

    expect(model?.writes).toEqual([{ system: 'push:live', label: 'Real-time push', family: 'push', icon: '📡' }]);
  });
});

describe('buildModels — internal state writes (database)', () => {
  const db: SystemFamily = {
    variable: 'shippingDb',
    system: 'db:shipping',
    family: 'database',
    label: 'Database',
    icon: '🗄️',
    outbound: false,
  };
  const occurrence: StepOccurrence = {
    text: 'a shipment is created',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const decl: StepDeclaration = {
    pattern: 'a shipment is created',
    source: 'a shipment is created',
    role: 'outcome',
    operation: 'Fact',
    observes: 'shippingDb.tables.shipment.created',
    file: 'steps.ts',
    line: 1,
  };

  // The run's observable name is the key to its payload.
  it('files an asserted DB write as internal state, not as an outbound write', () => {
    const [model] = buildModels([decl], [occurrence], [], [], [], [], [], [db]);

    expect(model?.writes).toEqual([]);
    expect(model?.stateChanges).toEqual([
      {
        system: 'db:shipping',
        label: 'shipment.created',
        family: 'database',
        icon: '🗄️',
        key: 'db:shipping.shipment.created',
      },
    ]);
  });

  // The step says which whole table its slice cuts, for what reads the model to know a check of it covers this one.
  it('names, on a step that checks a slice, the whole table of that slice', () => {
    const family: SystemFamily = { ...db, slices: { awaitingShipment: 'shipment' } };
    const [model] = buildModels([{ ...decl, observes: 'shippingDb.tables.awaitingShipment.created' }], [occurrence], [], [], [], [], [], [family]);

    expect(model?.gherkin?.[0]?.systems).toEqual([
      { key: 'db:shipping.awaitingShipment.created', family: 'database', table: 'db:shipping.shipment.created', reading: 'change' },
    ]);
  });

  it('names no whole table on a step that checks a whole table', () => {
    const family: SystemFamily = { ...db, slices: { awaitingShipment: 'shipment' } };
    const [model] = buildModels([decl], [occurrence], [], [], [], [], [], [family]);

    expect(model?.gherkin?.[0]?.systems).toEqual([{ key: 'db:shipping.shipment.created', family: 'database', reading: 'change' }]);
  });

  // A document database names its slices `collections`, a cache `keys`; both are a slice, not the whole.
  it.each([
    ['a collection', 'catalogDb.collections.products.updated', 'db:catalog', 'products.updated'],
    ['a key slice', 'notified.keys.notified', 'cache:notified', 'notified'],
  ])('ranges %s asserted under its own name, not the whole system', (_, observes, system, slice) => {
    const family: SystemFamily = { ...db, variable: observes.split('.')[0]!, system };
    const [model] = buildModels([{ ...decl, observes }], [occurrence], [], [], [], [], [], [family]);

    expect(model?.stateChanges).toEqual([expect.objectContaining({ system, label: slice, key: `${system}.${slice}` })]);
  });

  it('does not make it a dependency', () => {
    const [model] = buildModels([decl], [occurrence], [], [], [], [], [], [db]);
    expect(model?.dependencies).toEqual([]);
  });

  // Only the role separates the seed from the assertion: without it, a `Given.Fact` became a phantom
  // "not produced" output.
  const seededOccurrence: StepOccurrence = {
    text: 'the following shipments exist',
    role: 'context',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const seededDecl: StepDeclaration = {
    pattern: 'the following shipments exist',
    source: 'the following shipments exist',
    role: 'context',
    operation: 'State',
    observes: 'shippingDb',
    file: 'steps.ts',
    line: 1,
  };

  it('files a Given.Fact on a database as an input, not as produced internal state', () => {
    const [model] = buildModels([seededDecl], [seededOccurrence], [], [], [], [], [], [db]);

    expect(model?.stateChanges).toEqual([]);
    expect(model?.dependencies).toEqual([
      { name: 'shippingDb', system: 'db:shipping', failing: false, description: undefined, family: 'database' },
    ]);
  });

  it('keeps the table a Given prepares when the step names it', () => {
    const tableDecl: StepDeclaration = { ...seededDecl, observes: 'shippingDb.tables.shipment' };

    const [model] = buildModels([tableDecl], [seededOccurrence], [], [], [], [], [], [db]);

    expect(model?.dependencies).toEqual([
      { name: 'shippingDb', system: 'db:shipping', failing: false, description: undefined, family: 'database', tables: ['shipment'] },
    ]);
  });

  // Placing a resource is creating it somewhere — the system it prepares stays an input of the action.
  it('takes the system a ResourceInScope prepares for an input, and its phrase for the scope', () => {
    const placedDecl: StepDeclaration = { ...seededDecl, operation: 'ResourceInScope', scopeLabel: 'another account' };

    const [model] = buildModels([placedDecl], [seededOccurrence], [], [], [], [], [], [db]);

    expect(model?.dependencies).toEqual([
      { name: 'shippingDb', system: 'db:shipping', failing: false, description: undefined, family: 'database' },
    ]);
    expect(model?.stateChanges).toEqual([]);
    expect(model?.resourceScope).toEqual(['another account']);
  });

  // 065: a fact in two systems is two inputs of the action.
  it('takes each system a fact applies in for an input of the action', () => {
    const appliedDecl: StepDeclaration = { ...seededDecl, observes: undefined, facets: ['shippingDb', 'profiles'] };

    const [model] = buildModels([appliedDecl], [seededOccurrence], [], [], [], [], [], [db]);

    expect(model?.dependencies.map((dependency) => dependency.name)).toEqual(['profiles', 'shippingDb']);
    expect(model?.stateChanges).toEqual([]);
  });

  // A Then.State checks the state, it produces nothing: its tile never reads "not produced".
  it('does not take a Then.State on a database for an effect produced, nor for an input', () => {
    const checkedOccurrence: StepOccurrence = { ...seededOccurrence, text: 'a pending request exists', role: 'outcome' };
    const checkedDecl: StepDeclaration = { ...seededDecl, pattern: 'a pending request exists', source: 'a pending request exists', role: 'outcome' };

    const [model] = buildModels([checkedDecl], [checkedOccurrence], [], [], [], [], [], [db]);

    expect(model?.stateChanges).toEqual([]);
    expect(model?.dependencies).toEqual([]);
  });
});

describe('buildModels — the actor of the phrase', () => {
  const occurrence: StepOccurrence = {
    text: 'Alice invites Bob',
    role: 'action',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const invite = (performer?: string): StepDeclaration => ({
    pattern: '{inviter:customer} invites {invitee:merchandiser}',
    source: '{inviter:customer} invites {invitee:merchandiser}',
    role: 'action',
    operation: 'ActorPerforms',
    ...(performer === undefined ? {} : { performer }),
    file: 'steps.ts',
    line: 1,
  });

  it('attributes the scenario to the actor in front of .performs(', () => {
    const [model] = buildModels([invite('invitee')], [occurrence], [], ['customer', 'merchandiser']);
    expect(model?.actors).toEqual(['Bob']);
  });

  it('does not guess the actor when the body does not say it', () => {
    const [model] = buildModels([invite()], [occurrence], [], ['customer', 'merchandiser']);
    expect(model?.actors).toEqual([]);
  });

  it('takes the only actor of the phrase, whatever the placeholder name', () => {
    const declaration: StepDeclaration = { ...invite(), pattern: 'the {user:customer} leaves', source: 'the {user:customer} leaves' };
    const [model] = buildModels([declaration], [{ ...occurrence, text: 'the customer leaves' }], [], ['customer']);
    expect(model?.actors).toEqual(['customer']);
  });
});

describe('buildModels — observed Browser.route', () => {
  const route: SystemFamily = {
    variable: 'Browser.route',
    system: 'dom:route',
    family: 'ui',
    label: 'route',
    icon: '🖥️',
    outbound: false,
  };
  const decl: StepDeclaration = {
    pattern: 'the user is redirected to {string}',
    source: 'the user is redirected to {string}',
    role: 'outcome',
    operation: 'Fact',
    observes: 'Browser.route',
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = {
    text: 'the user is redirected to "/warehouse/wh-1"',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };

  it('files the route as a ui state change, so a redirect becomes an effect', () => {
    const [model] = buildModels([decl], [occurrence], [], [], [], [], [], [route]);

    expect(model?.writes).toEqual([]);
    expect(model?.stateChanges).toEqual([
      { system: 'dom:route', label: 'route', family: 'ui', icon: '🖥️', key: 'dom:route' },
    ]);
  });
});

describe('buildModels — ways of doing', () => {
  const declaration: StepDeclaration = {
    pattern: 'the member opens the tasks board',
    source: 'the member opens the tasks board',
    role: 'action',
    operation: 'ActorPerforms',
    defaultWay: 'the direct URL',
    ways: ['the Tâches tab'],
    file: 'steps.ts',
    line: 1,
  };
  const occurrence: StepOccurrence = { text: 'the member opens the tasks board', role: 'action', feature: 'f.feature', scenario: 's', line: 1, scenarioLine: 1, key: scenarioKey('f.feature', 1, 's') };

  it('attaches the ways of its step to the phrase, the default way first', () => {
    const [model] = buildModels([declaration], [occurrence]);
    expect(model?.gherkin?.[0]?.ways).toEqual({ step: 'the member opens the tasks board', ways: ['the direct URL', 'the Tâches tab'] });
  });

  it('attaches nothing to a step with a single way', () => {
    const { defaultWay: _default, ways: _ways, ...single } = declaration;
    const [model] = buildModels([single], [occurrence]);
    expect(model?.gherkin?.[0]).not.toHaveProperty('ways');
  });
});

describe('buildModels — a former body played', () => {
  const restricted: StepDeclaration = {
    pattern: 'the {actor} email is unconfirmed',
    source: 'the {actor} email is unconfirmed',
    role: 'context',
    operation: 'ActorHasRoles',
    roleLabels: ['email_unconfirmed'],
    legacy: { deps: [{ op: 'customers.me', failing: false }] },
    file: 'steps.ts',
    line: 1,
  };
  const plain: StepDeclaration = { pattern: /^the customer is not enabled$/, source: 'the customer is not enabled', role: 'context', file: 'steps.ts', line: 2 };
  const occurrence = (text: string, scenario: string): StepOccurrence => ({
    text,
    role: 'context',
    feature: 'f.feature',
    scenario,
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, scenario),
  });

  it('gives its meaning to a scenario whose every step is semantic', () => {
    const [model] = buildModels([restricted, plain], [occurrence('the customer email is unconfirmed', 'migrated')], [], ['customer']);

    expect(actorContextOf(model!, 'customer').roles).toEqual(['email_unconfirmed']);
    expect(model?.gherkin?.[0]).toMatchObject({ semantic: true });
    expect(model?.dependencies).toEqual([]);
  });

  it('keeps the roles an actor was last given, as the run does: a later step withdrawing them leaves none', () => {
    const asMerchandiser: StepDeclaration = { ...restricted, pattern: 'the {actor} acts as a merchandiser', source: 'the {actor} acts as a merchandiser', roleLabels: ['merchandiser'] };
    const withoutRights: StepDeclaration = { ...restricted, pattern: 'the {actor} acts without merchandiser rights', source: 'the {actor} acts without merchandiser rights', roleLabels: [], line: 3 };
    const [model] = buildModels([asMerchandiser, withoutRights], [occurrence('the customer acts as a merchandiser', 'refused'), occurrence('the customer acts without merchandiser rights', 'refused')], [], ['customer']);

    expect(actorContextOf(model!, 'customer')).toMatchObject({ roles: [], rolesExplicit: true });
  });

  it('keeps the roles of each actor when two are given theirs', () => {
    const asMerchandiser: StepDeclaration = { ...restricted, pattern: 'the {actor} acts as a merchandiser', source: 'the {actor} acts as a merchandiser', roleLabels: ['merchandiser'] };
    const [model] = buildModels([restricted, asMerchandiser], [occurrence('the customer email is unconfirmed', 'two'), occurrence('the merchant acts as a merchandiser', 'two')], [], ['customer', 'merchant']);

    expect(actorContextOf(model!, 'customer')).toMatchObject({ roles: ['email_unconfirmed'], rolesExplicit: true });
    expect(actorContextOf(model!, 'merchant')).toMatchObject({ roles: ['merchandiser'], rolesExplicit: true });
  });

  it('leaves an actor given no roles their default ones while another actor is given theirs', () => {
    const signedIn: StepDeclaration = { pattern: 'the {actor} is signed in', source: 'the {actor} is signed in', role: 'context', operation: 'ActorSignedIn', file: 'steps.ts', line: 4 };
    const defaultRoles = new Map([['merchant', ['merchandiser']]]);
    const [model] = buildModels([restricted, signedIn], [occurrence('the customer email is unconfirmed', 'two'), occurrence('the merchant is signed in', 'two')], [], ['customer', 'merchant'], [], [], [], [], defaultRoles);

    expect(actorContextOf(model!, 'merchant')).toMatchObject({ roles: ['merchandiser'], rolesExplicit: false });
  });

  it('signs out only the actor the phrase names, as the run does', () => {
    const signedOut: StepDeclaration = { pattern: 'the {actor} is not signed in', source: 'the {actor} is not signed in', role: 'context', operation: 'ActorSignedOut', file: 'steps.ts', line: 4 };
    const expired: StepDeclaration = { pattern: 'the {actor} session has expired', source: 'the {actor} session has expired', role: 'context', operation: 'ActorHasInvalidCredentials', authLabel: 'expired session', file: 'steps.ts', line: 5 };
    const [model] = buildModels([signedOut, expired], [occurrence('the customer is not signed in', 'two'), occurrence('the customer session has expired', 'two'), occurrence('the merchant session has expired', 'two')], [], ['customer', 'merchant']);

    expect(actorContextOf(model!, 'customer').authentications).toEqual(['expired session', 'no credentials']);
    expect(actorContextOf(model!, 'merchant').authentications).toEqual(['expired session']);
  });

  it('gives a business fact only to the actor the phrase names', () => {
    const premium: StepDeclaration = { pattern: 'the {actor} holds a premium account', source: 'the {actor} holds a premium account', role: 'context', operation: 'ActorProperty', propertyName: 'premium account', file: 'steps.ts', line: 4 };
    const [model] = buildModels([premium], [occurrence('the customer holds a premium account', 'two')], [], ['customer', 'merchant']);

    expect(actorContextOf(model!, 'customer').facts).toEqual(['premium account']);
    expect(actorContextOf(model!, 'merchant').facts).toEqual([]);
  });

  it('attributes nothing in a scenario that keeps a plain step, and keeps the stubs of the former body', () => {
    const [model] = buildModels(
      [restricted, plain],
      [occurrence('the customer email is unconfirmed', 'legacy'), occurrence('the customer is not enabled', 'legacy')],
      [],
      ['customer'],
    );

    expect(actorContextOf(model!, 'customer').rolesExplicit).toBe(false);
    expect(model?.semanticSteps).toBe(0);
    expect(model?.gherkin?.[0]).toMatchObject({ semantic: false, legacy: true });
    expect(model?.dependencies.map((dependency) => dependency.system)).toEqual(['customers']);
  });
});

describe('buildModels — a command a Given mocks', () => {
  const operations = [{ name: 'refundPayment', description: 'Refund a payment', kind: 'command' as const }];
  const bindings = [{ variable: 'payments', system: 'payments:payments', backend: 'payments', view: 'payments', operations: { refundPayment: 'refundPayment' } }];
  const mocked: StepDeclaration = { pattern: 'the payment provider accepts refunds', source: 'the payment provider accepts refunds', role: 'context', operation: 'State', observes: 'payments.refundPayment', file: 'steps.ts', line: 1 };
  const given: StepOccurrence = { text: 'the payment provider accepts refunds', role: 'context', feature: 'f.feature', scenario: 's', line: 2, scenarioLine: 1, key: scenarioKey('f.feature', 1, 's') };

  it('names no system after a variable a semantic step mocks, which no declared system or operation bears', () => {
    const throughVariable: StepDeclaration = { ...mocked, deps: [{ op: 'lookup', failing: true }, { op: 'payments.refundPayment', failing: false }] };
    const [model] = buildModels([throughVariable], [given], [], [], [], operations, bindings, []);

    expect(model?.dependencies.map((dependency) => dependency.system)).toEqual(['payments:payments']);
  });

  it('keeps the undeclared dependencies of a plain step by their name', () => {
    const plainMock: StepDeclaration = { pattern: /^the payment provider accepts refunds$/, source: 'the payment provider accepts refunds', role: 'context', deps: [{ op: 'refunds.accept', failing: false }], file: 'steps.ts', line: 1 };
    const [model] = buildModels([plainMock], [given], [], [], [], operations, bindings, []);

    expect(model?.dependencies.map((dependency) => dependency.system)).toEqual(['refunds']);
  });

  it('is a preparation, not an effect the scenario verifies: it stays a dependency and keeps its step', () => {
    const [model] = buildModels([mocked], [given], [], [], [], operations, bindings, []);

    expect(model?.writes).toEqual([]);
    expect(model?.dependencies.map((dependency) => dependency.system)).toEqual(['payments:payments']);
    expect(model?.gherkin?.[0]?.systems?.map((system) => system.key)).toEqual(['payments:payments:refundPayment']);
  });
});

describe('buildModels — a fact with several checks reads as one fact per check', () => {
  const db: SystemFamily = { variable: 'ordersDb', system: 'db:orders', family: 'database', label: 'Database', icon: '🗄️', outbound: false };
  const page: SystemFamily = { variable: 'Checkout.summary', system: 'dom:checkout::summary', family: 'ui', label: 'Interface', icon: '▤', outbound: false };
  const families = [mailer, db, page];
  const operations = [{ name: 'refundPayment', description: 'Refund a payment', kind: 'command' as const }];
  const bindings = [{ variable: 'payments', system: 'payments:payments', backend: 'payments', view: 'payments', operations: { refundPayment: 'refundPayment' } }];
  const occurrenceOf = (text: string, line: number): StepOccurrence => ({
    text,
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  });
  const declaration = (pattern: string, line: number, fields: Partial<StepDeclaration>): StepDeclaration => ({
    pattern,
    source: pattern,
    role: 'outcome',
    file: 'steps.ts',
    line,
    ...fields,
  });

  const fact = declaration('the order is refunded', 1, {
    operation: 'Fact',
    checks: [
      { verb: 'requested', observes: 'payments.refundPayment' },
      { verb: 'changedIn', observes: 'ordersDb.tables.orders.updated' },
      { verb: 'unchangedIn', observes: 'mailbox' },
      { verb: 'holdsIn', observes: 'ordersDb' },
      { verb: 'holdsIn', observes: 'Checkout.summary' },
    ],
  });
  const oneCheckEach = [
    declaration('the payment provider is asked to refund', 1, { operation: 'Fact', checks: [{ verb: 'requested', observes: 'payments.refundPayment' }] }),
    declaration('the order is now refunded', 2, { operation: 'Fact', checks: [{ verb: 'changedIn', observes: 'ordersDb.tables.orders.updated' }] }),
    declaration('no mail is sent', 3, { operation: 'Fact', checks: [{ verb: 'unchangedIn', observes: 'mailbox' }] }),
    declaration('the order holds its refund', 4, { operation: 'Fact', checks: [{ verb: 'holdsIn', observes: 'ordersDb' }] }),
    declaration('the summary is shown', 5, { operation: 'Fact', checks: [{ verb: 'holdsIn', observes: 'Checkout.summary' }] }),
  ];

  const [asFact] = buildModels([fact], [occurrenceOf('the order is refunded', 1)], [], [], [], operations, bindings, families);
  const [asThens] = buildModels(
    oneCheckEach,
    oneCheckEach.map((single, index) => occurrenceOf(String(single.pattern), index + 1)),
    [],
    [],
    [],
    operations,
    bindings,
    families,
  );

  it('counts the same writes, state changes, absences and dependencies', () => {
    expect(asFact?.writes).toEqual(asThens?.writes);
    expect(asFact?.stateChanges).toEqual(asThens?.stateChanges);
    expect(asFact?.absences?.map(({ system, family }) => ({ system, family }))).toEqual(
      asThens?.absences?.map(({ system, family }) => ({ system, family })),
    );
    expect(asFact?.dependencies).toEqual(asThens?.dependencies);
  });

  it('shows on its phrase every system its checks read, an absence struck through', () => {
    expect(asFact?.gherkin?.[0]?.systems).toEqual(asThens?.gherkin?.flatMap((step) => step.systems ?? []));
  });

  it('keeps how each check of a Then reads its system: what changed, what holds, an absence struck through', () => {
    const systems = asFact?.gherkin?.[0]?.systems ?? [];

    expect(systems.map((system) => (system.absent === true ? 'absence' : system.reading))).toEqual(['change', 'change', 'absence', 'state', 'state']);
  });

  it('keeps the change when a Then both reads an element and sees it appear', () => {
    const seen = declaration('the summary appears', 1, {
      operation: 'Fact',
      checks: [
        { verb: 'shown', observes: 'Checkout.summary' },
        { verb: 'appears', observes: 'Checkout.summary' },
      ],
    });
    const [model] = buildModels([seen], [occurrenceOf('the summary appears', 1)], [], [], [], operations, bindings, families);

    expect(model?.gherkin?.[0]?.systems?.map((system) => system.reading)).toEqual(['change']);
  });

  it('keeps no reading for a Given: it prepares, it verifies nothing', () => {
    const seeded = declaration('an order is stored', 1, { role: 'context', operation: 'State', observes: 'ordersDb' });
    const [model] = buildModels([seeded], [{ ...occurrenceOf('an order is stored', 1), role: 'context' }], [], [], [], operations, bindings, families);

    expect(model?.gherkin?.[0]?.systems?.map((system) => system.reading)).toEqual([undefined]);
  });

  it('counts what a page shows now as an output, the lib reading it', () => {
    expect(asFact?.stateChanges?.map((change) => change.system)).toContain('dom:checkout::summary');
  });

  it('names the head of the phrase, for a tool that mutates the suite by kind of step', () => {
    expect(asFact?.gherkin?.[0]?.operation).toBe('Fact');
  });

  // A state its callback reads is mentioned, not measured: removing the check leaves no unasserted effect there.
  it('marks the system a check only mentions apart from those it measured', () => {
    const systems = asFact?.gherkin?.[0]?.systems ?? [];

    expect(systems.filter((system) => system.mentioned === true).map((system) => system.family)).toEqual(['database']);
    expect(systems.filter((system) => system.mentioned !== true && system.absent !== true).length).toBe(3);
  });
});

describe('buildModels — the verbs of each family read as changedIn and unchangedIn', () => {
  const db: SystemFamily = { variable: 'ordersDb', system: 'db:orders', family: 'database', label: 'Database', icon: '🗄️', outbound: false };
  const families = [mailer, db];
  const operations = [{ name: 'refundPayment', description: 'Refund a payment', kind: 'command' as const }];
  const bindings = [{ variable: 'payments', system: 'payments:payments', backend: 'payments', view: 'payments', operations: { refundPayment: 'refundPayment' } }];
  const occurrence: StepOccurrence = {
    text: 'the order is refunded',
    role: 'outcome',
    feature: 'f.feature',
    scenario: 's',
    line: 1,
    scenarioLine: 1,
    key: scenarioKey('f.feature', 1, 's'),
  };
  const base = { pattern: 'the order is refunded', source: 'the order is refunded', role: 'outcome' as const, file: 'steps.ts', line: 1, operation: 'Fact' as const };
  const modelOf = (checks: StepDeclaration['checks']) => buildModels([{ ...base, checks }], [occurrence], [], [], [], operations, bindings, families)[0];

  it('counts the same writes, state changes, absences and dependencies', () => {
    const written = modelOf([
      { verb: 'requested', observes: 'payments.refundPayment' },
      { verb: 'notSent', observes: 'mailbox' },
      { verb: 'updatedIn', observes: 'ordersDb.tables.orders.updated' },
      { verb: 'notCreatedIn', observes: 'ordersDb.tables.audit.created' },
    ]);
    const generic = modelOf([
      { verb: 'requested', observes: 'payments.refundPayment' },
      { verb: 'unchangedIn', observes: 'mailbox' },
      { verb: 'changedIn', observes: 'ordersDb.tables.orders.updated' },
      { verb: 'unchangedIn', observes: 'ordersDb.tables.audit.created' },
    ]);

    expect(written?.writes).toEqual(generic?.writes);
    expect(written?.stateChanges).toEqual(generic?.stateChanges);
    expect(written?.absences).toEqual(generic?.absences);
    expect(written?.dependencies).toEqual(generic?.dependencies);
    expect(written?.gherkin?.[0]?.systems).toEqual(generic?.gherkin?.[0]?.systems);
  });
});

describe('buildModels — what the browser keeps, read as it stands or checked as a change', () => {
  const storage: SystemFamily = { variable: 'shopStorage', system: 'storage:shop', family: 'storage', label: 'Storage', icon: '🗃️', outbound: false };
  const drafts: SystemFamily = { variable: 'shopDatabase', system: 'idb:shop', family: 'storage', label: 'Storage', icon: '🗃️', outbound: false };
  const occurrence: StepOccurrence = { text: 'the browser keeps the cart', role: 'outcome', feature: 'f.feature', scenario: 's', line: 1, scenarioLine: 1, key: scenarioKey('f.feature', 1, 's') };
  const base = { pattern: 'the browser keeps the cart', source: 'the browser keeps the cart', role: 'outcome' as const, file: 'steps.ts', line: 1, operation: 'Fact' as const };
  const modelOf = (checks: StepDeclaration['checks']) => buildModels([{ ...base, checks }], [occurrence], [], [], [], [], [], [storage, drafts])[0];

  // A write of the act a step only read is told from one it did not look at by the key, not by the storage.
  it('says which key a .holdsIn read, the storage it names staying the system of the step', () => {
    const read = modelOf([{ verb: 'holdsIn', observes: 'shopStorage.keys.cart' }]);

    expect(read?.gherkin?.[0]?.systems).toEqual([{ key: 'storage:shop', family: 'storage', mentioned: true, reads: 'storage:shop.cart', reading: 'state' }]);
  });

  it('says no key for a .holdsIn that reads a system whole', () => {
    const read = modelOf([{ verb: 'holdsIn', observes: 'shopStorage' }]);

    expect(read?.gherkin?.[0]?.systems).toEqual([{ key: 'storage:shop', family: 'storage', mentioned: true, reading: 'state' }]);
  });

  it('counts a key a .changedIn checks as a state the use case produces, under its own name', () => {
    const checked = modelOf([{ verb: 'changedIn', observes: 'shopStorage.keys.cart' }]);

    expect(checked?.stateChanges?.map((change) => change.key)).toEqual(['storage:shop.cart']);
  });

  it('counts a store of a browser database a .changedIn checks under the name of the store', () => {
    const checked = modelOf([{ verb: 'changedIn', observes: 'shopDatabase.stores.reviewDrafts' }]);

    expect(checked?.stateChanges?.map((change) => change.key)).toEqual(['idb:shop.reviewDrafts']);
  });
});

describe('buildModels — the trigger a scenario plays', () => {
  const listOrders = {
    name: 'listOrders',
    description: 'List the orders',
    routes: [],
    triggers: [
      { name: 'v1', routes: [{ method: 'GET', path: '/v1/orders' }] },
      { name: 'v2', routes: [{ method: 'GET', path: '/v2/orders' }] },
    ],
  };
  const lists = (performsTrigger: StepDeclaration['performsTrigger'], extra: Partial<StepDeclaration> = {}): StepDeclaration => ({
    pattern: '(a ){actor} lists the orders on the {api:word} API',
    source: '(a ){actor} lists the orders on the {api:word} API',
    role: 'action',
    operation: 'ActorPerforms',
    performs: 'listOrders',
    ...(performsTrigger === undefined ? {} : { performsTrigger }),
    file: 'steps.ts',
    line: 1,
    ...extra,
  });
  const occurrence = (text: string, line = 4): StepOccurrence => ({
    text,
    role: 'action',
    feature: 'list-orders.feature',
    scenario: 's',
    line,
    scenarioLine: 3,
    key: scenarioKey('list-orders.feature', 3, 's'),
  });
  const modelOf = (declaration: StepDeclaration, text: string) =>
    buildModels([declaration], [occurrence(text)], [], ['customer'], [listOrders])[0];

  it('plays the trigger the step names in plain', () => {
    const model = modelOf(lists({ kind: 'named', name: 'v2' }), 'a customer lists the orders on the old API');

    expect(model?.actions).toEqual(['List the orders']);
    expect(model?.triggerChoices).toEqual([{ action: 'List the orders', trigger: 'v2' }]);
  });

  it('plays the trigger the Gherkin gives the placeholder', () => {
    const model = modelOf(lists({ kind: 'placeholder', name: 'api' }), 'a customer lists the orders on the v1 API');

    expect(model?.triggerChoices).toEqual([{ action: 'List the orders', trigger: 'v1' }]);
  });

  it('refuses a value of the Gherkin the use case has no trigger for, at the step’s line', () => {
    const model = modelOf(lists({ kind: 'placeholder', name: 'api' }), 'a customer lists the orders on the V3 API');

    expect(model?.triggerChoices).toEqual([]);
    expect(model?.triggerRefusal).toEqual({ line: 4, useCase: 'listOrders', written: 'V3', triggers: ['v1', 'v2'] });
  });

  it('plays the trigger of each way of doing, the default one as the scenario', () => {
    const model = modelOf(
      lists({ kind: 'named', name: 'v2' }, { defaultWay: 'the new API', ways: ['the old API'], wayTriggers: { 'the old API': { kind: 'named', name: 'v1' } } }),
      'a customer lists the orders on the v2 API',
    );

    expect(model?.triggerChoices).toEqual([
      { action: 'List the orders', trigger: 'v2' },
      { action: 'List the orders', trigger: 'v1', way: 'the old API' },
    ]);
  });

  it('plays no trigger for a use case of one endpoint', () => {
    const readOrder = { name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/orders/:id' }] };
    const [model] = buildModels([lists(undefined, { performs: 'readOrder' })], [occurrence('a customer lists the orders on the v2 API')], [], ['customer'], [readOrder]);

    expect(model?.actions).toEqual(['Read an order']);
    expect(model?.triggerChoices).toEqual([]);
  });
});

describe('buildModels — where a scenario is written, and what its steps play', () => {
  const declared = (pattern: StepDeclaration['pattern'], source: string): StepDeclaration => ({ pattern, source, role: 'outcome', file: 'steps.ts', line: 1, ...(pattern instanceof RegExp ? {} : { operation: 'HttpStatus' as const }) });
  const played = (text: string): StepOccurrence => ({ text, role: 'outcome', feature: 'f.feature', scenario: 's', line: 4, scenarioLine: 3, key: scenarioKey('f.feature', 7, 's'), rule: 'A paid order is kept', exampleLine: 7 });

  it('keeps the pattern each step plays, a regular expression as it is written, and none for a step nothing defines', () => {
    const declarations = [declared('the {actor} receives {int}', 'the {actor} receives {int}'), declared(/^the order (\w+) is kept$/, '/^the order (\\w+) is kept$/')];

    const [model] = buildModels(declarations, ['the service receives 403', 'the order o1 is kept', 'nobody defined this'].map(played), [], ['service']);

    expect(model?.gherkin?.map((step) => step.pattern)).toEqual(['the {actor} receives {int}', '/^the order (\\w+) is kept$/', undefined]);
    expect(model).toMatchObject({ rule: 'A paid order is kept', exampleLine: 7, line: 3 });
  });
});
