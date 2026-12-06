import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import {
  forwardArrowOf,
  returnArrowOf,
  sequenceDetailOf,
  sequenceDetailScreenOf,
  sequenceScreenOf,
  sequenceSetupOf,
  sequenceShownOf,
  type SequenceRunReading,
  type SequenceStepReading,
} from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/sequence/sequence-screen-view';

describe('what the sequence view shows', () => {
  it('shows the setup guide, nothing, the technical calls alone or the diagram', () => {
    const view = { messages: [{}], technical: [{}, {}] };
    expect([
      sequenceShownOf(undefined, true),
      sequenceShownOf({ sequence: {} }, false),
      sequenceShownOf({ sequence: {}, sequenceView: { messages: [], technical: [{}, {}, {}] } }, true),
      sequenceShownOf({ sequenceView: view }, false),
      sequenceShownOf({ sequence: {}, sequenceView: view }, false),
    ]).toEqual([{ kind: 'setup' }, { kind: 'none' }, { kind: 'technicalOnly', count: 3 }, { kind: 'none' }, { kind: 'diagram' }]);
  });

  it('says which steps of the setup are done, and what comes next', () => {
    expect([
      sequenceSetupOf({ stage: 'declare' }),
      sequenceSetupOf({ stage: 'install', packageFound: true, startedByCompose: true }),
      sequenceSetupOf({ stage: 'instrument' }),
      sequenceSetupOf({ stage: 'untraced' }),
      sequenceSetupOf({ stage: 'other-sdk' }),
    ]).toEqual([
      {
        where: 'other',
        steps: [
          { key: 'declare', done: false, state: 'current' },
          { key: 'install', done: false, state: 'todo' },
          { key: 'start', done: false, state: 'todo' },
          { key: 'forward', done: false, state: 'todo' },
        ],
        done: 0,
        next: 'run',
      },
      {
        where: 'compose',
        steps: [
          { key: 'declare', done: true, state: 'done' },
          { key: 'install', done: true, state: 'done' },
          { key: 'start', done: false, state: 'current' },
          { key: 'forward', done: false, state: 'todo' },
        ],
        done: 2,
        next: 'run',
      },
      {
        where: 'other',
        steps: [
          { key: 'declare', done: true, state: 'done' },
          { key: 'install', done: false, state: 'current' },
          { key: 'start', done: false, state: 'check' },
          { key: 'forward', done: false, state: 'check' },
        ],
        done: 1,
        next: 'instrument',
      },
      { quiet: 'untraced' },
      { quiet: 'otherSdk' },
    ]);
  });
});

describe('the setup guide after a run that wrote no trace', () => {
  // The diagnosis knows that the service wrote no trace, not whether it missed the instrumentation or the variable.
  it('marks the start and the trace file both to check, and puts neither forward alone', () => {
    const { steps } = sequenceSetupOf({ stage: 'instrument', packageFound: true }) as { steps: readonly { key: string; state: string }[] };

    expect(steps.map((step) => [step.key, step.state])).toEqual([
      ['declare', 'done'],
      ['install', 'done'],
      ['start', 'check'],
      ['forward', 'check'],
    ]);
  });
});

describe('the arrows and the details of the sequence', () => {
  it('does not mark a write no step checked in a scenario that did not reach its checks', () => {
    expect(forwardArrowOf({ label: 'insert order', effect: 'silent', detail: { kind: 'span' } }, false)).toEqual({ text: 'insert order', silent: false });
  });

  it('marks a write no step checked, and says the code of a return', () => {
    expect([
      forwardArrowOf({ label: 'insert order', effect: 'silent', detail: { kind: 'span' } }, true),
      forwardArrowOf({ label: 'POST /pickups', effect: 'observed', detail: { kind: 'span' } }, true),
      returnArrowOf({ label: 'POST /pickups', answered: 503, detail: { kind: 'span' } }),
      returnArrowOf({ label: 'GET /rates', answered: 200, detail: { kind: 'span' } }),
      returnArrowOf({ label: 'publish', detail: { kind: 'span' } }),
    ]).toEqual([
      { text: '⚠ insert order', silent: true },
      { text: 'POST /pickups', silent: false },
      { text: '↳ 503 · POST /pickups', titleLabel: '503 · POST /pickups', tone: 'caution' },
      { text: '↳ 200 · GET /rates', titleLabel: '200 · GET /rates', tone: 'ok' },
      { text: '↳ publish', titleLabel: 'publish', tone: null },
    ]);
  });

  it('shows as a failure the answer the judgement points at, any other answer by its meaning', () => {
    expect([
      returnArrowOf({ label: 'GET /customers/me', answered: 404, detail: { kind: 'entry', request: 0 } }, true).tone,
      returnArrowOf({ label: 'GET /customers/me', answered: 404, detail: { kind: 'entry', request: 0 } }, false).tone,
      returnArrowOf({ label: 'GET /rates', answered: 200, detail: { kind: 'span' } }).tone,
    ]).toEqual(['failed', 'caution', 'ok']);
  });

  it('opens what a message carries', () => {
    const run: SequenceRunReading = {
      requests: [
        { method: 'GET', path: '/orders', request: '', response: '[]' },
        { method: 'POST', path: '/orders', request: '{"items":3}', response: '{"id":1}' },
      ],
      observedEffects: [{ system: 'mail:outbox:send', samples: ['mail'] }],
      consumedQueries: [{ system: 'rates:api:getRate', samples: ['rate'] }],
      silentEffects: [{ system: 'db:audit', samples: ['audit'] }],
    };
    const step: SequenceStepReading = {
      category: 'http.out',
      name: 'POST',
      target: 'carrier',
      status: 'ok',
      startUnixNano: '1700000000000000000',
      endUnixNano: '1700000000012345678',
      attributes: { 'url.path': '/pickups', 'http.status': 201, 'messaging.message.body': '{"type":"OrderPlaced"}' },
    };
    expect([
      sequenceDetailOf({ label: 'Places an order', detail: { kind: 'entry', request: 1 } }, step, run),
      sequenceDetailOf({ label: 'OrderPlaced', detail: { kind: 'message', direction: 'emitted', topic: 'orders' } }, step, run),
      sequenceDetailOf({ label: 'insert order', detail: { kind: 'rows', rows: [{ id: 1 }, { id: 2 }] } }, step, run),
      sequenceDetailOf(
        {
          label: 'effects',
          detail: {
            kind: 'effects',
            effects: [
              { channel: 'silent', index: 0 },
              { channel: 'observed', index: 3 },
              { channel: 'consumed', index: 0 },
            ],
          },
        },
        step,
        run,
      ),
      sequenceDetailOf({ label: 'POST /pickups', detail: { kind: 'span', declared: { system: 'carrier:api', description: 'Books a pickup' } } }, step, run),
      sequenceDetailOf(
        { label: 'SELECT', detail: { kind: 'span' } },
        { category: 'db', name: 'SELECT', status: 'ok', startUnixNano: 'not a number' },
        undefined,
      ),
    ]).toEqual([
      { kind: 'entry', label: 'Places an order', exchange: { method: 'POST', path: '/orders', request: '{"items":3}', response: '{"id":1}' } },
      { kind: 'message', label: 'OrderPlaced', direction: 'emitted', topic: 'orders', body: '{"type":"OrderPlaced"}' },
      { kind: 'rows', label: 'insert order', rows: [{ id: 1 }, { id: 2 }] },
      { kind: 'effects', payloads: [run.silentEffects![0], run.consumedQueries![0]] },
      {
        kind: 'span',
        category: 'http.out',
        name: 'POST',
        target: 'carrier',
        declared: { system: 'carrier:api', description: 'Books a pickup' },
        status: 'ok',
        durationMs: 12.345678,
        attributes: [
          ['http.status', '201'],
          ['messaging.message.body', '{"type":"OrderPlaced"}'],
          ['url.path', '/pickups'],
        ],
      },
      { kind: 'span', category: 'db', name: 'SELECT', status: 'ok', attributes: [] },
    ]);
  });
});

const setupOf = (stage: string, packageFound: boolean, startedByCompose: boolean) => ({
  stage,
  packageFound,
  startedByCompose,
  configFile: 'semantic-cucumber.json',
  declarationLine: '"sequenceTrace": "reports/sequence.ndjson"',
  installCommand: 'npm install --save-dev @semantic-cucumber/otel',
  startCommand: 'node --import @semantic-cucumber/otel/register dist/server.js',
});

describe('the screen of the sequence', () => {
  it('points a service that starts its own OpenTelemetry SDK to the documentation of that case', () => {
    expect(sequenceScreenOf(undefined, setupOf('other-sdk', true, true), true)).toEqual({
      kind: 'setupQuiet',
      title: { key: 'sequence.none' },
      text: { key: 'sequence.setup.otherSdk', params: { docs: 'https://semantic-cucumber.dev/docs/run/sequence-diagrams#existing-sdk' } },
    });
  });

  it('says the setup guide: a lone sentence, or its steps, the progress and what comes next', () => {
    expect([
      sequenceScreenOf(undefined, setupOf('untraced', true, true), true),
      sequenceScreenOf(undefined, setupOf('declare', false, true), true),
      sequenceScreenOf(undefined, setupOf('instrument', true, false), false),
    ]).toEqual([
      { kind: 'setupQuiet', title: { key: 'sequence.none' }, text: { key: 'sequence.setup.untraced' } },
      {
        kind: 'setup',
        title: { key: 'sequence.setup.title' },
        intro: { key: 'sequence.setup.intro' },
        progress: { percent: 0, label: { key: 'sequence.setup.progress', params: { count: 0, total: 4 } } },
        steps: [
          {
            key: 'declare',
            state: 'current',
            mark: '1',
            title: { key: 'sequence.setup.step.declare.title' },
            tag: null,
            body: {
              text: { key: 'sequence.setup.step.declare.text', params: { file: 'semantic-cucumber.json' } },
              command: '"sequenceTrace": "reports/sequence.ndjson"',
              copy: { key: 'sequence.setup.copy' },
              note: { key: 'sequence.setup.versioned' },
              add: { key: 'sequence.setup.add' },
            },
          },
          {
            key: 'install',
            state: 'todo',
            mark: '2',
            title: { key: 'sequence.setup.step.install.title' },
            tag: null,
            body: {
              text: { key: 'sequence.setup.step.install.text' },
              command: 'npm install --save-dev @semantic-cucumber/otel',
              copy: { key: 'sequence.setup.copy' },
              note: null,
              add: null,
            },
          },
          {
            key: 'start',
            state: 'todo',
            mark: '3',
            title: { key: 'sequence.setup.step.start.title' },
            tag: null,
            body: {
              text: { key: 'sequence.setup.step.start.compose' },
              command: 'node --import @semantic-cucumber/otel/register dist/server.js',
              copy: { key: 'sequence.setup.copy' },
              note: null,
              add: null,
            },
          },
          {
            key: 'forward',
            state: 'todo',
            mark: '4',
            title: { key: 'sequence.setup.step.forward.title' },
            tag: null,
            body: {
              text: { key: 'sequence.setup.step.forward.compose' },
              command: 'SEMANTIC_CUCUMBER_TRACE_FILE: ${SEMANTIC_CUCUMBER_TRACE_FILE:-}',
              copy: { key: 'sequence.setup.copy' },
              note: null,
              add: null,
            },
          },
        ],
        next: { label: { key: 'sequence.setup.next.run' }, warn: false },
      },
      {
        kind: 'setup',
        title: { key: 'sequence.setup.title' },
        intro: { key: 'sequence.setup.intro' },
        progress: { percent: 50, label: { key: 'sequence.setup.progress', params: { count: 2, total: 4 } } },
        steps: [
          {
            key: 'declare',
            state: 'done',
            mark: '✓',
            title: { key: 'sequence.setup.step.declare.title' },
            tag: { key: 'sequence.setup.done' },
            body: null,
          },
          {
            key: 'install',
            state: 'done',
            mark: '✓',
            title: { key: 'sequence.setup.step.install.title' },
            tag: { key: 'sequence.setup.done' },
            body: null,
          },
          {
            key: 'start',
            state: 'check',
            mark: '3',
            title: { key: 'sequence.setup.step.start.title' },
            tag: { key: 'sequence.setup.toCheck' },
            body: {
              text: { key: 'sequence.setup.step.start.other' },
              command: 'node --import @semantic-cucumber/otel/register dist/server.js',
              copy: { key: 'sequence.setup.copy' },
              note: null,
              add: null,
            },
          },
          {
            key: 'forward',
            state: 'check',
            mark: '4',
            title: { key: 'sequence.setup.step.forward.title' },
            tag: { key: 'sequence.setup.toCheck' },
            body: {
              text: { key: 'sequence.setup.step.forward.other' },
              command: 'SEMANTIC_CUCUMBER_TRACE_FILE',
              copy: { key: 'sequence.setup.copy' },
              note: null,
              add: null,
            },
          },
        ],
        next: { label: { key: 'sequence.setup.next.instrument' }, warn: true },
      },
    ]);
  });

  it('says no sequence, and the technical calls alone', () => {
    expect([
      sequenceScreenOf({ sequence: { steps: [] } }, null, false),
      sequenceScreenOf(
        {
          sequence: { steps: [] },
          sequenceView: {
            participants: [],
            messages: [],
            rows: [],
            technical: [
              { step: 0, path: '/token' },
              { step: 1, path: '/health' },
            ],
          } as never,
        },
        null,
        false,
      ),
    ]).toEqual([
      { kind: 'none', title: { key: 'sequence.none' }, hint: { key: 'sequence.noneHint' } },
      { kind: 'technicalOnly', title: { key: 'sequence.noBusiness' }, hint: { key: 'sequence.technicalOnly', params: { count: 2 } } },
    ]);
  });

  // A published page has no setup guide: its reader learns where the procedure is written, in words, not in jargon.
  it('sends the reader of a scenario without sequence to the page of the documentation that explains the tracing', () => {
    const hintIn = (locale: 'en' | 'fr') => createTranslator(CATALOGS[locale], locale)('sequence.noneHint');

    expect(hintIn('en')).toBe('The service under test was not traced during this run. The "Sequence diagrams" page of the documentation explains how to instrument it.');
    expect(hintIn('fr')).toBe("Le service testé n'a pas été tracé pendant ce run. La page « Diagrammes de séquence » de la documentation explique comment l'instrumenter.");
  });

  it('names the caller of a scenario without actor in the reader\'s language', () => {
    const sequenceView = {
      participants: [
        { name: '', label: '', kind: 'actor' },
        { name: 'orders', label: 'orders', kind: 'sut' },
      ],
      messages: [{ from: 0, to: 1, label: 'POST /orders', category: 'http.in', step: 0, detail: { kind: 'entry', request: 0 } }],
      rows: [{ kind: 'call', message: 0 }],
      technical: [],
    };
    const screen = sequenceScreenOf({ sequence: { steps: [{ name: 'POST' }] }, sequenceView } as never, null, false);

    expect(screen.kind === 'diagram' ? screen.participants : []).toEqual([
      { kind: 'actor', label: { key: 'sequence.unnamedActor' } },
      { kind: 'sut', label: 'orders' },
    ]);
  });

  it('says the diagram: its lifelines, each arrow with its label and tooltip, the foot and the technical calls', () => {
    const sequenceView = {
      participants: [
        { name: 'customer', label: 'customer', kind: 'actor' },
        { name: 'orders', label: 'orders', kind: 'sut' },
        { name: 'db', label: 'orders-db', kind: 'db' },
        { name: 'carrier', label: 'carrier:api', kind: 'api' },
      ],
      messages: [
        { from: 0, to: 1, label: 'POST /orders', category: 'http.in', step: 0, answered: 201, detail: { kind: 'entry', request: 0 } },
        { from: 1, to: 2, label: 'insert order', category: 'db', step: 1, effect: 'silent', detail: { kind: 'rows', rows: [{ id: 1 }] } },
        { from: 1, to: 3, label: 'POST /pickups', category: 'http.out', step: 2, effect: 'observed', answered: 503, detail: { kind: 'span' } },
        { from: 1, to: 1, label: 'validate', category: 'other', step: 3, detail: { kind: 'span' } },
      ],
      rows: [
        { kind: 'call', message: 0 },
        { kind: 'oneway', message: 1 },
        { kind: 'roundtrip', message: 2 },
        { kind: 'self', message: 3 },
        { kind: 'return', message: 0 },
      ],
      technical: [{ step: 4, path: '/token' }],
    };
    const sequence = { steps: [{ name: 'POST' }, { name: 'INSERT' }, { name: 'POST' }, { name: 'validate' }, { name: 'GET' }] };
    const stopped = sequenceScreenOf({ status: 'failed', sequence, sequenceView } as never, null, false);
    expect(stopped.kind === 'diagram' && stopped.rows[1]?.label).toMatchObject({ text: 'insert order', title: 'insert order', silent: false });

    expect(sequenceScreenOf({ status: 'passed', sequence, sequenceView } as never, null, false)).toEqual({
      kind: 'diagram',
      participants: [
        { kind: 'actor', label: 'customer' },
        { kind: 'sut', label: 'orders' },
        { kind: 'db', label: 'orders-db' },
        { kind: 'api', label: 'carrier:api' },
      ],
      rows: [
        {
          kind: 'call',
          message: 0,
          from: 0,
          to: 1,
          category: 'http.in',
          label: { text: 'POST /orders', title: 'POST /orders', silent: false, back: false, tone: null },
        },
        {
          kind: 'oneway',
          message: 1,
          from: 1,
          to: 2,
          category: 'db',
          label: {
            text: '⚠ insert order',
            title: { key: 'sequence.silentWrite', params: { label: 'insert order' } },
            silent: true,
            back: false,
            tone: null,
          },
        },
        {
          kind: 'roundtrip',
          message: 2,
          from: 1,
          to: 3,
          category: 'http.out',
          label: { text: 'POST /pickups', title: 'POST /pickups', silent: false, back: false, tone: null },
        },
        {
          kind: 'self',
          message: 3,
          from: 1,
          to: 1,
          category: 'other',
          label: { text: 'validate', title: 'validate', silent: false, back: false, tone: null },
        },
        {
          kind: 'return',
          message: 0,
          from: 0,
          to: 1,
          category: 'http.in',
          label: {
            text: '↳ 201 · POST /orders',
            title: { key: 'sequence.responseTitle', params: { label: '201 · POST /orders' } },
            silent: false,
            back: true,
            tone: 'ok',
          },
        },
      ],
      foot: { key: 'sequence.foot', params: { count: 4 } },
      technical: {
        summary: { key: 'sequence.technicalCalls', params: { count: 1 } },
        items: [{ name: 'GET', path: '/token' }],
      },
    });
  });
});

describe('the screen of the detail of a message', () => {
  const run: SequenceRunReading = {
    requests: [{ method: 'POST', path: '/orders', request: '{"items":3}', response: 'not json' }],
    silentEffects: [{ system: 'db:audit', samples: ['audit'] }],
  };
  const step: SequenceStepReading = {
    category: 'http.out',
    name: 'POST',
    target: 'carrier',
    status: 'ok',
    startUnixNano: '1700000000000000000',
    endUnixNano: '1700000000012345678',
    attributes: { 'url.path': '/pickups', 'messaging.message.body': '{"type":"OrderPlaced"}' },
  };
  const rowsTable = (rows: readonly unknown[]) => `table(${rows.length})`;

  it('says an entry, a message, rows and effects', () => {
    expect([
      sequenceDetailScreenOf({ label: 'Places an order', detail: { kind: 'entry', request: 0 } }, step, run, 'orders', rowsTable),
      sequenceDetailScreenOf({ label: 'Places an order', detail: { kind: 'entry', request: 4 } }, step, run, undefined, rowsTable),
      sequenceDetailScreenOf({ label: 'OrderPlaced', detail: { kind: 'message', direction: 'received', topic: 'orders' } }, step, run, 'orders', rowsTable),
      sequenceDetailScreenOf({ label: 'insert order', detail: { kind: 'rows', rows: [{ id: 1 }, { id: 2 }] } }, step, run, 'orders', rowsTable),
      sequenceDetailScreenOf({ label: 'effects', detail: { kind: 'effects', effects: [{ channel: 'silent', index: 0 }] } }, step, run, 'orders', rowsTable),
    ]).toEqual([
      {
        kind: 'entry',
        title: 'Places an order',
        sub: 'POST /orders',
        received: { key: 'sequence.requestReceived', params: { app: 'orders' } },
        request: '{\n  "items": 3\n}',
        responseOf: { key: 'sequence.responseOf', params: { app: 'orders' } },
        response: 'not json',
      },
      {
        kind: 'entry',
        title: 'Places an order',
        sub: null,
        received: { key: 'sequence.requestReceived', params: { app: { key: 'sequence.testedApp' } } },
        request: null,
        responseOf: { key: 'sequence.responseOf', params: { app: { key: 'sequence.testedApp' } } },
        response: null,
      },
      {
        kind: 'message',
        title: 'OrderPlaced',
        topic: 'orders',
        heading: { key: 'box.eventReceived' },
        body: '{\n  "type": "OrderPlaced"\n}',
      },
      {
        kind: 'rows',
        title: 'insert order',
        summary: { key: 'sequence.rowsWritten', params: { count: 2 } },
        table: 'table(2)',
      },
      { kind: 'effects', payloads: [{ system: 'db:audit', samples: ['audit'] }] },
    ]);
  });

  it('says a call: its name, its declaration, its status and duration, its attributes or their absence', () => {
    expect([
      sequenceDetailScreenOf(
        { label: 'POST /pickups', detail: { kind: 'span', declared: { system: 'carrier:api', description: 'Books a pickup' } } },
        step,
        run,
        'orders',
        rowsTable,
      ),
      sequenceDetailScreenOf(
        { label: 'SELECT', detail: { kind: 'span' } },
        { category: 'db', name: 'SELECT', status: 'error', startUnixNano: 'not a number' },
        undefined,
        'orders',
        rowsTable,
      ),
    ]).toEqual([
      {
        kind: 'span',
        title: { key: 'sequence.detail.title', params: { category: 'http.out', name: 'POST' } },
        target: 'carrier',
        declared: { key: 'sequence.detail.declared', params: { system: 'carrier:api', description: 'Books a pickup' } },
        meta: { list: [{ key: 'sequence.status', params: { status: 'ok' } }, '12.3 ms'], as: 'dots' },
        attributes: [
          ['messaging.message.body', '{"type":"OrderPlaced"}'],
          ['url.path', '/pickups'],
        ],
        empty: null,
      },
      {
        kind: 'span',
        title: { key: 'sequence.detail.title', params: { category: 'db', name: 'SELECT' } },
        target: null,
        declared: null,
        meta: { list: [{ key: 'sequence.status', params: { status: 'error' } }], as: 'dots' },
        attributes: [],
        empty: { key: 'sequence.noPayload' },
      },
    ]);
  });
});
