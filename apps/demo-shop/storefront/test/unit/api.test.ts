import { describe, expect, it } from 'vitest';
import { callApi } from '../../common/src/api';

function answering(status: number, body?: unknown, contentType = 'application/json') {
  const calls: { input: string; init: RequestInit }[] = [];
  const fetcher = async (input: string, init: RequestInit) => {
    calls.push({ input, init });
    const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { 'content-type': contentType } });
  };
  return { fetcher, calls };
}

describe('a call to a service', () => {
  it('gives the body of a success', async () => {
    const { fetcher } = answering(200, { token: 't' });
    expect(await callApi({ method: 'POST', path: '/api/customers/sessions' }, fetcher)).toEqual({ ok: true, status: 200, body: { token: 't' } });
  });

  it('sends the body as JSON and the token as a bearer', async () => {
    const { fetcher, calls } = answering(200, {});
    await callApi({ method: 'POST', path: '/x', body: { email: 'a' }, token: 'abc' }, fetcher);
    expect(calls[0]?.init.body).toBe('{"email":"a"}');
    expect(calls[0]?.init.headers).toMatchObject({ Authorization: 'Bearer abc', 'Content-Type': 'application/json' });
  });

  it('sends no authorization without a token', async () => {
    const { fetcher, calls } = answering(200, {});
    await callApi({ method: 'GET', path: '/x' }, fetcher);
    expect(calls[0]?.init.headers).not.toHaveProperty('Authorization');
  });

  it('gives the message a refusal carries', async () => {
    const { fetcher } = answering(401, { error: 'Wrong e-mail or password.' });
    expect(await callApi({ method: 'POST', path: '/x' }, fetcher)).toEqual({ ok: false, status: 401, error: 'Wrong e-mail or password.' });
  });

  it('names the status when a refusal carries no message', async () => {
    const { fetcher } = answering(500, 'boom', 'text/plain');
    expect(await callApi({ method: 'GET', path: '/x' }, fetcher)).toEqual({ ok: false, status: 500, error: 'The service answered 500.' });
  });

  it('accepts a success without content', async () => {
    const { fetcher } = answering(204, undefined, '');
    expect(await callApi({ method: 'DELETE', path: '/x' }, fetcher)).toMatchObject({ ok: true, status: 204 });
  });

  it('accepts a success whose body is empty, whatever its type', async () => {
    const { fetcher } = answering(200, '', 'application/json');
    expect(await callApi({ method: 'POST', path: '/x' }, fetcher)).toEqual({ ok: true, status: 200, body: undefined });
  });

  // A development server answers its own page for any address: that is no service.
  it('takes a page served in place of the service for an unavailable service', async () => {
    const { fetcher } = answering(200, '<!doctype html>', 'text/html');
    expect(await callApi({ method: 'GET', path: '/x' }, fetcher)).toMatchObject({ ok: false, status: 503 });
  });

  it('takes a network failure for an unavailable service', async () => {
    const fetcher = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await callApi({ method: 'GET', path: '/x' }, fetcher)).toMatchObject({ ok: false, status: 503 });
  });
});
