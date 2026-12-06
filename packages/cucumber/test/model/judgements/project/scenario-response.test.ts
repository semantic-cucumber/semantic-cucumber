import { describe, expect, it } from 'vitest';
import { answeredInSequence, scenarioResponseOf } from '../../../../src/model/judgements/project/scenario-response';
import type { SequenceMessage } from '../../../../src/model/sequence/sequence-view';

describe('the response a scenario got, against the one it expects', () => {
  it('finds nothing unexpected when the last act got a code the scenario expects', () => {
    expect(scenarioResponseOf(['404'], [{ useCase: 'readDefaultAddress', status: 404 }])).toEqual({ expected: ['404'], received: '404', unexpected: false });
  });

  it('tells the code the last act got when the scenario expects another', () => {
    expect(scenarioResponseOf(['200'], [{ useCase: 'readOwnAccount', status: 404 }])).toEqual({ expected: ['200'], received: '404', unexpected: true });
  });

  it('judges the act the scenario checks, not the acts that set it up before', () => {
    const answered = [
      { useCase: 'signUp', status: 201 },
      { useCase: 'deleteAccount', status: 401 },
    ];

    expect(scenarioResponseOf(['401'], answered)).toEqual({ expected: ['401'], received: '401', unexpected: false });
  });

  it('judges nothing without a code received, or without a code expected', () => {
    expect([scenarioResponseOf(['200'], undefined), scenarioResponseOf(['200'], []), scenarioResponseOf([], [{ useCase: 'signIn', status: 200 }])]).toEqual([undefined, undefined, undefined]);
  });
});

describe('the body of the answer the scenario checks', () => {
  const exchange = (status: number, body: unknown) => ({ method: 'POST', path: '/orders', response: JSON.stringify({ status, headers: { 'content-type': 'application/json' }, body }) });
  const signedUp = exchange(201, { id: 'c-1' });

  it('reads the body of the request the last act got its code from, indented, without the headers', () => {
    const answered = [
      { useCase: 'signUp', status: 201, request: 0 },
      { useCase: 'placeOrder', status: 201, request: 1 },
    ];

    const placed = { ...exchange(201, { id: 'o-7', lines: 2 }), request: '{"sku":"mug"}' };

    expect(scenarioResponseOf(['201'], answered, [signedUp, placed])?.answer).toEqual({
      method: 'POST',
      path: '/orders',
      request: '{"sku":"mug"}',
      served: { kind: 'json', text: '{\n  "id": "o-7",\n  "lines": 2\n}' },
    });
  });

  it('reads a body that is no JSON as its text, and a file the run kept as its size', () => {
    const served = (body: string) => scenarioResponseOf(['200'], [{ useCase: 'downloadInvoice', status: 200, request: 0 }], [exchange(200, body)])?.answer?.served;

    expect([served('Order accepted'), served('2048 bytes, application/pdf')]).toEqual([
      { kind: 'text', text: 'Order accepted' },
      { kind: 'text', text: '2048 bytes, application/pdf' },
    ]);
  });

  it('tells an answer without a body apart from an answer the run did not keep', () => {
    const answeredDeleted = [{ useCase: 'deleteOrder', status: 204, request: 0 }];

    expect([
      scenarioResponseOf(['204'], answeredDeleted, [exchange(204, '')])?.answer?.served,
      scenarioResponseOf(['204'], [{ useCase: 'deleteOrder', status: 204 }], [exchange(204, '')])?.answer?.served,
    ]).toEqual([{ kind: 'none' }, undefined]);
  });
});

describe('the answer of the scenario, found in its sequence', () => {
  const message = (over: Partial<SequenceMessage>): SequenceMessage => ({ from: 0, to: 1, label: 'GET /customers/me', category: 'http.in', step: 0, detail: { kind: 'span' }, ...over });

  it('points at the answer of the last request the scenario sent, the one the code it got came on', () => {
    const messages = [message({ answered: 201, label: 'POST /customers' }), message({ category: 'db', label: 'SELECT customer' }), message({ answered: 404 })];

    expect(answeredInSequence({ expected: ['200'], received: '404', unexpected: true }, messages)).toEqual({ expected: ['200'], received: '404', unexpected: true, message: 2 });
  });

  it('points at nothing when the sequence holds no answer with the code the act got', () => {
    const response = { expected: ['200'], received: '404', unexpected: true };

    expect([answeredInSequence(response, [message({ answered: 500 })]), answeredInSequence(response, undefined)]).toEqual([response, response]);
  });
});
