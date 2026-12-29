import type { BoxView, Command, SequenceView } from '@semantic-cucumber/cucumber/lsp-protocol';

const reveal: Command<'semanticCucumber.reveal'> = { title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: 'file:///p/a.ts', range: { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } } } }] };

export const BOX: Exclude<BoxView, { unavailable: string }> = {
  title: 'A customer tracks the parcel',
  run: { status: { text: 'passed', intention: 'passed' }, duration: '16 ms', date: 'Last run 2026-10-16 14:03' },
  triggers: [{ name: { text: 'Customer', link: reveal }, kind: 'human actor', intention: 'actorHuman', payloads: [] }],
  inputs: [{ name: { text: 'db:shipments', link: reveal }, kind: 'SQL database', systemKind: 'SqlDatabase', label: 'shipmentsDb', intention: 'system', payloads: ['{"id":1}'] }],
  useCase: { title: { text: 'Track the parcel', link: reveal }, subtitle: 'A customer tracks the parcel', alsoPerforms: [{ text: 'Notify the customer' }] },
  outputs: [
    { name: { text: 'bus:shipping' }, label: 'not produced', intention: 'notRun', payloads: [] },
    { name: { text: 'mail' }, label: 'expected, not produced', intention: 'failed', payloads: [] },
    { name: { text: 'db:audit' }, label: 'not checked', intention: 'unchecked', payloads: [] },
    { name: { text: 'carrier' }, kind: 'External API', systemKind: 'ExternalApi', intention: 'absence', payloads: [] },
  ],
  outcomes: ['200', '404'],
  labels: { box: 'Box', sequence: 'Sequence', close: 'Esc to close', inputs: 'Inputs', outputs: 'Outputs', noInput: 'no input', noOutput: 'no side effect', noTrigger: 'unknown actor', useCase: 'USE CASE', showSteps: 'Gherkin', payload: 'payload', request: 'request', response: 'response' },
  sections: {
    requests: { heading: 'Requests', requests: [{ title: 'GET /orders/o-2', status: { text: '200', intention: 'passed' }, response: '{}' }, { title: 'GET /health' }] },
    uncalledStubs: { heading: 'Stubs never called', stubs: ['carrier:createLabel'] },
    steps: { heading: 'Steps', steps: [{ keyword: 'Given', text: { text: 'Alice is a customer', link: reveal }, plain: false }, { keyword: 'Then', text: { text: 'the clock <is> frozen' }, status: { text: 'failed', intention: 'failed' }, message: 'boom', plain: true }] },
  },
};

const ENTRY = { title: 'GET /orders — GET /orders/o-2', blocks: [{ heading: 'Request received by shipping', text: '—' }, { heading: 'Response of shipping', text: '{"id":1}' }] };

export const SEQUENCE: Exclude<SequenceView, { unavailable: string }> = {
  title: 'A customer tracks the parcel',
  participants: [
    { label: 'Customer', intention: 'actorHuman', shape: 'actor' },
    { label: 'shipping', intention: 'useCase', shape: 'sut' },
    { label: 'db:shipments', intention: 'system', shape: 'db' },
  ],
  arrows: [
    { kind: 'call', category: 'http.in', from: 0, to: 1, label: 'GET /orders', detail: ENTRY },
    { kind: 'oneway', category: 'db', from: 1, to: 2, label: 'INSERT shipments', detail: { title: 'INSERT shipments', blocks: [{ heading: '1 row written', table: { columns: ['id', 'status'], rows: [['s-1', 'DONE']] } }] } },
    { kind: 'return', category: 'http.in', from: 1, to: 0, label: 'GET /orders', detail: ENTRY },
  ],
  foot: '2 exchanges of the use case. Click an arrow for its details.',
  technical: { heading: '1 technical call (auth, infra) — outside the use case', calls: ['token POST /auth'] },
};
