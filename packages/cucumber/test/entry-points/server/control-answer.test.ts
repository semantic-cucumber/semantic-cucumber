import { describe, expect, it } from 'vitest';
import { answerToFailure, parsedBody, withFields } from '../../../src/entry-points/server/control-answer';

describe('the body of a control request', () => {
  it('reads an empty body as no field at all', () => {
    expect(parsedBody('')).toEqual({});
  });

  it('reads the fields of a JSON object', () => {
    expect(parsedBody('{"id":"orders","members":["a"]}')).toEqual({ id: 'orders', members: ['a'] });
  });

  it.each(['not json', '[1, 2]', '"text"', '42', 'null'])('refuses %s: only a JSON object carries fields', (body) => {
    expect(parsedBody(body)).toBeUndefined();
  });
});

describe('a control handler that reads fields', () => {
  it('is handed the fields of a JSON object', () => {
    const handler = withFields((fields) => ({ status: 200, body: String(fields['id']) }));

    expect(handler('{"id":"orders"}')).toEqual({ status: 200, body: 'orders' });
  });

  it('is never called with a body that is not a JSON object: the request is answered 400', () => {
    let called = false;
    const handler = withFields(() => ((called = true), { status: 200 }));

    expect(handler('not json')).toEqual({ status: 400, body: 'a JSON object expected' });
    expect(called).toBe(false);
  });
});

describe('the answer to a control handler that failed unexpectedly', () => {
  it('says 500 with what went wrong', () => {
    expect(answerToFailure(new Error('git exploded'))).toEqual({ status: 500, body: 'git exploded' });
  });

  it('says what was thrown even when it is no error', () => {
    expect(answerToFailure('a bare string')).toEqual({ status: 500, body: 'a bare string' });
  });
});
