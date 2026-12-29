import { describe, expect, it } from 'vitest';
import { boxSceneScreenOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-scene-screen';
import { type BoxStage } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import type { ViewText } from '../../../../../../../../../src/support/view-text';
import { effectLabelSaidOf, statusSaidOf, systemTypeSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';
import { readableLabel } from '../../../../../../../../../src/report/ui/text/labels';
import { inEnglish } from '../../../../home/in-english';

const labels = { readableLabel, pageLabel: (route: string) => `page(${route})`, statusSaid: statusSaidOf, typeSaid: systemTypeSaidOf, effectLabelSaid: effectLabelSaidOf, say: (text: ViewText) => inEnglish(text) as string };
const actorKinds = { customer: 'human', hook: 'webhook', billing: 'service' };

const stage: BoxStage = {
  trigger: { actors: [{ name: 'customer' }, { name: 'hook' }, { name: 'billing' }, { name: 'ghost' }] },
  inputs: [
    { kind: 'tile', family: 'partner', system: 'customers:directory', heading: { backend: 'customers', sub: 'directory', operation: 'getCustomer', description: 'Reads a user' }, label: { key: 'box.queryRead' }, state: 'read', payloads: [{ system: 'customers:directory:getCustomer', samples: ['{"id":1}'] }] },
    { kind: 'tile', family: 'database', system: 'db:stock', heading: { title: 'stock', sub: '' }, label: { text: 'stock' }, state: 'seeded', payloads: [] },
    { kind: 'tile', family: 'cache', system: 'cache:sessions', heading: { title: 'sessions', sub: 'user', operation: 'get' }, label: { text: 'user' }, state: 'plain', payloads: [] },
  ],
  outputs: [
    { kind: 'tile', family: 'mail', system: 'mail:outbox', heading: { title: 'outbox', sub: '' }, label: { systemLabel: 'Mail' }, state: 'notProduced', payloads: [] },
    { kind: 'tile', family: 'queue', system: 'jobs', heading: { title: 'jobs', sub: 'retry' }, label: { systemLabel: 'Retry jobs' }, state: 'unasserted', payloads: [{ system: 'jobs', samples: ['{}'] }] },
    { kind: 'absence', family: 'mail', system: 'mail:audit', heading: { title: 'audit', sub: '' }, label: 'Mail', check: 'broken' },
    { kind: 'absence', family: 'screen', system: 'dom:/orders/:orderId::cancelDialog', heading: { title: 'cancelDialog', sub: '' }, label: 'Order placed', check: 'verified' },
  ],
  returns: [],
  core: { kind: 'useCase', name: { text: 'Place an order' }, sub: { route: 'POST /v1/orders' }, drafts: 2 },
  outcomes: [
    { code: '201', tone: 'ok' },
    { code: '409', tone: 'caution' },
  ],
  eventTriggered: false,
};

const run = {
  otherReactions: [{ system: 'db:ledger' }],
  undeclaredTables: [],
  undeclaredCalls: [
    { method: 'GET', path: '/rates', count: 1 },
    { method: 'POST', path: '/audit', count: 3 },
  ],
  staticCalls: [
    { method: 'GET', path: '/catalog', count: 2, operation: 'catalog:api:list', samples: ['{"items":[]}'] },
    { method: 'POST', path: '/ping', count: 1 },
  ],
};

describe('the screen of the scene of a Box', () => {
  it('says the scene of a use case played by actors, outside the explorer: its tiles, its absences, its core and its draft, its codes and its calls', () => {
    expect(boxSceneScreenOf(stage, run, 'failed', false, actorKinds, labels)).toEqual({
  trigger: {
    actors: [
      { name: 'Customer', icon: 'person', kind: { key: 'actorKind.human' } },
      { name: 'Hook', icon: 'globe', kind: { key: 'actorKind.webhook' } },
      { name: 'Billing', icon: 'server', kind: { key: 'actorKind.service' } },
      { name: 'Ghost', icon: 'person', kind: null },
    ],
  },
  headings: { inputs: { key: 'box.inputs' }, outputs: { key: 'box.outputs' } },
  inputs: [
    {
      kind: 'tile', family: 'partner', system: 'customers:directory', state: 'read',
      title: 'Customers', sub: 'directory',
      operation: { text: 'getCustomer', title: 'Reads a user' },
      type: { key: 'systemType.partner' },
      label: { key: 'box.queryRead' },
      payloads: [{ system: 'customers:directory:getCustomer', samples: ['{"id":1}'] }],
      payloadBadge: '◉ payload',
    },
    {
      kind: 'tile', family: 'database', system: 'db:stock', state: 'seeded',
      title: 'stock', sub: null, operation: null,
      type: { key: 'systemType.base' },
      label: null,
      payloads: [], payloadBadge: null,
    },
    {
      kind: 'tile', family: 'cache', system: 'cache:sessions', state: 'plain',
      title: 'sessions', sub: 'user',
      operation: { text: 'get', title: 'get' },
      type: { key: 'systemType.cache' },
      label: null,
      payloads: [], payloadBadge: null,
    },
  ],
  outputs: [
    {
      kind: 'tile', family: 'mail', system: 'mail:outbox', state: 'notProduced',
      title: 'outbox', sub: null, operation: null,
      type: { key: 'systemType.mail' },
      label: { key: 'family.mail' },
      payloads: [], payloadBadge: null,
    },
    {
      kind: 'tile', family: 'queue', system: 'jobs', state: 'unasserted',
      title: 'jobs', sub: 'retry', operation: null,
      type: 'queue',
      label: 'Retry jobs',
      payloads: [{ system: 'jobs', samples: ['{}'] }],
      payloadBadge: '◉ payload',
    },
    { kind: 'absence', family: 'mail', system: 'mail:audit', title: 'audit', sub: null, check: 'broken', label: { key: 'family.mail' }, state: { key: 'box.absenceBroken' } },
    { kind: 'absence', family: 'screen', system: 'dom:/orders/:orderId::cancelDialog', title: 'cancelDialog', sub: null, check: 'verified', label: 'Order placed', state: { key: 'box.absenceVerified' } },
  ],
  returns: [],
  noInput: null,
  noOutput: null,
  core: {
    kind: { key: 'box.core.useCase' },
    name: 'Place an order',
    sub: { text: 'POST /v1/orders', route: true },
    status: { status: 'failed', label: { key: 'status.failed' } },
    draft: { watermark: { key: 'box.draft' }, banner: { key: 'box.draftBanner', params: { count: 2 } } },
  },
  http: { codes: [{ code: '201', tone: 'ok' }, { code: '409', tone: 'caution' }], label: 'HTTP' },
  handlers: null,
  unmocked: null,
  undeclaredCalls: {
    title: { key: 'box.undeclaredCalls.title', params: { count: 2 } },
    why: { key: 'box.undeclaredCalls.why' },
    calls: [
      { label: null, line: 'GET /rates', times: { key: 'box.undeclaredCalls.times', params: { count: 1 } }, payloads: null },
      { label: null, line: 'POST /audit', times: { key: 'box.undeclaredCalls.times', params: { count: 3 } }, payloads: null },
    ],
  },
  unverifiedCalls: null,
  staticCalls: {
    title: { key: 'box.staticCalls.title', params: { count: 3 } },
    why: { key: 'box.staticCalls.why' },
    calls: [
      { label: 'catalog:api · list', line: 'GET /catalog', times: { key: 'box.undeclaredCalls.times', params: { count: 2 } }, payloads: [{ system: 'catalog:api:list', change: { kind: 'entries', count: 2 }, samples: ['{"items":[]}'] }] },
      { label: null, line: 'POST /ping', times: { key: 'box.undeclaredCalls.times', params: { count: 1 } }, payloads: null },
    ],
  },
});
  });

  it('says, of a scenario whose act got a code it did not expect, the code it got as its failure and the code it expected', () => {
    const scene = boxSceneScreenOf({ ...stage, unexpected: { expected: ['201'], received: '404' } }, run, 'failed', false, actorKinds, labels);

    expect(scene.http).toEqual({ codes: [{ code: '404', tone: 'failed' }], label: { key: 'box.http.unexpected', params: { expected: '201', received: '404' } } });
  });

  it('shows no code, and says the one expected, when no answer was recorded', () => {
    const scene = boxSceneScreenOf({ ...stage, unanswered: { expected: ['201'] } }, run, 'failed', false, actorKinds, labels);

    expect(scene.http).toEqual({ codes: [], label: { key: 'box.http.unanswered', params: { count: 1, expected: '201' } } });
  });

  it('opens behind the code the response the act got', () => {
    const answer = [{ system: 'POST /v1/orders', change: { kind: 'answer' }, samples: ['{"method":"POST"}'] }];

    expect(boxSceneScreenOf({ ...stage, answer }, run, 'passed', false, actorKinds, labels).http?.payloads).toEqual(answer);
  });

  it('explains under the scene the tiles drawn not mocked, counted', () => {
    const unmocked = { ...stage.inputs[0]!, state: 'unmocked' as const };

    expect(boxSceneScreenOf({ ...stage, inputs: [unmocked, unmocked] }, run, 'passed', false, actorKinds, labels).unmocked).toEqual({ key: 'box.unmocked.why', params: { count: 2 } });
    expect(boxSceneScreenOf(stage, run, 'passed', false, actorKinds, labels).unmocked).toBeNull();
  });

  it('says the calls a front observed without verifying them, by where they were seen, an empty kind left out', () => {
    const front = {
      unverifiedCalls: {
        authentication: [{ method: 'POST', path: '/oauth/token', count: 1 }],
        duringLoading: [{ method: 'GET', path: '/flags', count: 4 }],
        afterOpening: [],
      },
    };

    expect(boxSceneScreenOf(stage, front, 'passed', false, actorKinds, labels).unverifiedCalls).toEqual({
      title: { key: 'unverified.title', params: { count: 2 } },
      why: { key: 'unverified.why' },
      groups: [
        { label: { key: 'unverified.authentication' }, calls: [{ label: null, line: 'POST /oauth/token', times: { key: 'box.undeclaredCalls.times', params: { count: 1 } }, payloads: null }] },
        { label: { key: 'unverified.duringLoading' }, calls: [{ label: null, line: 'GET /flags', times: { key: 'box.undeclaredCalls.times', params: { count: 4 } }, payloads: null }] },
      ],
    });
  });

  it('says the scene of an event received without an actor, in the explorer: the event, no input nor output, the question of the other handlers', () => {
    const received: BoxStage = {
      trigger: { event: 'OrderConfirmed', payloads: [{ system: 'bus:orders', samples: ['{"type":"OrderConfirmed"}'] }] },
      inputs: [],
      outputs: [],
      returns: [],
      core: { kind: 'scenario', name: { scenario: 'mails the confirmation' }, sub: { journey: ['/', '/orders'] }, drafts: 0 },
      outcomes: [],
      eventTriggered: true,
    };
    expect([boxSceneScreenOf(received, { otherReactions: [], undeclaredTables: [{ table: 'audit' }] }, 'passed', true, actorKinds, labels), boxSceneScreenOf(received, undefined, undefined, true, actorKinds, labels).handlers]).toEqual([
  {
    trigger: {
      event: 'OrderConfirmed',
      label: { key: 'box.eventReceived' },
      payloads: [{ system: 'bus:orders', samples: ['{"type":"OrderConfirmed"}'] }],
    },
    headings: { inputs: { key: 'box.inputs' }, outputs: { key: 'box.outputs' } },
    inputs: [],
    outputs: [],
    returns: [],
    noInput: { key: 'box.noInput' },
    noOutput: { key: 'box.noSideEffect' },
    core: {
      kind: { key: 'box.core.scenario' },
      name: 'Mails the confirmation',
      sub: { text: 'page(/) › page(/orders)', route: false },
      status: null,
      draft: null,
    },
    http: null,
    handlers: {
      question: { key: 'box.handlers.question' },
      text: { key: 'box.handlers.ifSoList' },
      items: [{ key: 'box.handlers.provenance' }, { key: 'box.handlers.unchecked' }],
    },
    unmocked: null,
    undeclaredCalls: null,
    unverifiedCalls: null,
    staticCalls: null,
  },
  {
    question: { key: 'box.handlers.question' },
    text: { key: 'box.handlers.ifSo' },
    items: null,
  },
]);
  });

  it('says a draft by the requests its When sent, else an unknown actor, and a core named by its scenario', () => {
    const requests: BoxStage = { ...stage, trigger: { requests: [{ method: 'post', path: '/v1/orders', useCase: 'Place an order' }, { method: 'get', path: '/v1/health' }] }, core: { kind: 'useCase', name: { scenario: 'places an order' }, sub: { scenario: 'places an order' }, drafts: 0 } };
    const unknown: BoxStage = { ...stage, trigger: { unknownActor: true }, core: { kind: 'useCase', name: { text: 'Place an order' }, drafts: 0 } };
    expect([
      { trigger: boxSceneScreenOf(requests, undefined, undefined, true, actorKinds, labels).trigger, core: boxSceneScreenOf(requests, undefined, undefined, true, actorKinds, labels).core },
      { trigger: boxSceneScreenOf(unknown, undefined, 'passed', true, actorKinds, labels).trigger, core: boxSceneScreenOf(unknown, undefined, 'passed', true, actorKinds, labels).core },
    ]).toEqual([
  {
    trigger: {
      requests: [
        { line: 'POST /v1/orders', useCase: { key: 'box.request.useCase', params: { useCase: 'Place an order' } } },
        { line: 'GET /v1/health', useCase: { key: 'box.request.noUseCase' } },
      ],
    },
    core: {
      kind: { key: 'box.core.useCase' },
      name: 'Places an order',
      sub: { text: 'Places an order', route: false },
      status: null,
      draft: null,
    },
  },
  {
    trigger: { unknown: { key: 'box.unknownActor' } },
    core: {
      kind: { key: 'box.core.useCase' },
      name: 'Place an order',
      sub: null,
      status: null,
      draft: null,
    },
  },
]);
  });
});

describe('what comes back from an output to the use case', () => {
  const reservation = { system: 'inventory:reservations', status: 200, down: false, payloads: [{ system: 'inventory:reservations:reserveStock', samples: ['{"responseStatus":200}'] }] };
  const returning = (returns: BoxStage['returns']): BoxStage => ({ ...stage, returns });

  it('says the status the run saw, toned like a code, the whole exchange behind it', () => {
    expect(boxSceneScreenOf(returning([reservation]), undefined, 'passed', true, actorKinds, labels).returns).toEqual([
      { system: 'inventory:reservations', label: '200', tone: 'ok', title: { key: 'box.return.title' }, payloads: reservation.payloads },
    ]);
  });

  it('says a refusal in the tone of a refusal', () => {
    const refused = { ...reservation, status: 409 };

    expect(boxSceneScreenOf(returning([refused]), undefined, 'passed', true, actorKinds, labels).returns[0]).toMatchObject({ label: '409', tone: 'caution' });
  });

  it('says put down what the scenario put down, whatever the status the run saw', () => {
    const down = { ...reservation, status: 503, down: true };

    expect(boxSceneScreenOf(returning([down]), undefined, 'passed', true, actorKinds, labels).returns[0]).toMatchObject({ label: { key: 'box.return.down' }, tone: 'down' });
  });

  it('says an answer, with no status, without a run', () => {
    const unplayed = { system: 'inventory:reservations', down: false, payloads: [] };

    expect(boxSceneScreenOf(returning([unplayed]), undefined, undefined, true, actorKinds, labels).returns).toEqual([
      { system: 'inventory:reservations', label: { key: 'box.return.answer' }, tone: 'neutral', title: { key: 'box.return.title' }, payloads: [] },
    ]);
  });

  it('keeps the key of the output it leaves from', () => {
    const keyed = { ...reservation, key: 'inventory:reservations:reserveStock' };

    expect(boxSceneScreenOf(returning([keyed]), undefined, 'passed', true, actorKinds, labels).returns[0]).toMatchObject({ key: 'inventory:reservations:reserveStock' });
  });
});
