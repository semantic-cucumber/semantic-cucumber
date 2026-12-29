import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

const PAGE = `<!doctype html><html><body>
  <label id="password-label">Password <input type="PASSWORD"></label>
  <div id="password-wrapper"><span>Confirm</span><input type="password"></div>
  <div id="comment-wrapper"><span>Comment</span><input></div>
</body></html>`;

let server: http.Server;
let client: PlaywrightBrowserClient;
const keyframes: Adapters.DomKeyframe[] = [];

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  client = new PlaywrightBrowserClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, replay: true });
  client.replay!.onKeyframe((keyframe) => keyframes.push(keyframe));
  await client.open([], () => undefined);
}, 60_000);

afterAll(async () => {
  await client.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const failureOf = (promise: Promise<unknown>): Promise<Error> => promise.then(() => { throw new Error('the fill passed'); }, (error: Error) => error);

describe('a password typed through the Playwright client', () => {
  it('shows as dots in the replay when the fill targets the label of the field', async () => {
    await client.fill({ kind: 'css', value: '#password-label' }, 'S3cret!');

    expect(keyframes.at(-1)?.gesture).toMatchObject({ verb: 'fill', value: '••••••••' });
  }, 30_000);

  it('is quoted as dots in the error of a fill that fails, in its message and in its stack', async () => {
    const error = await failureOf(client.fill({ kind: 'css', value: '#password-wrapper' }, 'S3cret!'));

    expect(error.message).toContain('fill("••••••••")');
    expect(`${error.message}\n${error.stack}`).not.toContain('S3cret!');
  }, 30_000);

  it('is quoted as typed in the error of a fill on any other field', async () => {
    const error = await failureOf(client.fill({ kind: 'css', value: '#comment-wrapper' }, 'Lovely mug'));

    expect(error.message).toContain('fill("Lovely mug")');
  }, 30_000);
});
