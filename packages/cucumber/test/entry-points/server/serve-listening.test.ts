import { createServer, request, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { ServerAccess } from '../../../src/entry-points/server/access/server-access';
import { RIGHT_HEADER } from '../../../src/report/shell/served/page-right';
import { RunChannel } from '../../../src/entry-points/server/runs/run-channel';
import { isSameOrigin, serveReport } from '../../../src/entry-points/server/serve';

const access = new ServerAccess('the-token');
const WITH_A_RIGHT = { [RIGHT_HEADER]: 'the-token' };
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

/** A port free right now, found by letting the system pick one and releasing it. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return typeof address === 'object' && address !== null ? address.port : 0;
}

function serve(port: number, onPortTaken?: (taken: number, used: number) => void, channel = new RunChannel({ run: async () => true })): Promise<string> {
  return new Promise((resolve) => {
    servers.push(serveReport(() => 'page', resolve, { access, runs: () => channel, listening: { port, ...(onPortTaken ? { onPortTaken } : {}) } }));
  });
}

describe('the port of the served report', () => {
  it('is the one asked for, so the addresses survive a new launch', async () => {
    const port = await freePort();

    expect(await serve(port)).toBe(`http://localhost:${port}/`);
  });

  it('is the next free one when the one asked for is taken, and says so', async () => {
    const port = await freePort();
    const taken: [number, number][] = [];
    await serve(port);

    const url = await serve(port, (asked, used) => taken.push([asked, used]));

    expect(url).not.toBe(`http://localhost:${port}/`);
    expect(taken).toEqual([[port, Number(new URL(url).port)]]);
  });
});

describe('a request that acts on the served report', () => {
  it('is refused from another origin: any page in the browser may aim at localhost', async () => {
    const url = await serve(await freePort());

    const response = await fetch(new URL('/run', url), { method: 'POST', headers: { ...WITH_A_RIGHT, origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
  });

  it('is taken from the report itself', async () => {
    const url = await serve(await freePort());

    const response = await fetch(new URL('/run', url), { method: 'POST', headers: { ...WITH_A_RIGHT, origin: url.replace(/\/$/, '') } });

    expect(response.status).toBe(202);
  });

  it('stops the run going on, and answers that there is none to stop otherwise', async () => {
    const channel = new RunChannel({ run: () => new Promise<boolean>(() => undefined), stop: () => undefined });
    const url = await serve(await freePort(), undefined, channel);
    const stop = () => fetch(new URL('/stop', url), { method: 'POST', headers: { ...WITH_A_RIGHT, origin: url.replace(/\/$/, '') } });

    expect((await stop()).status).toBe(409);
    channel.start();
    expect((await stop()).status).toBe(202);
  });

  it('counts localhost and 127.0.0.1 on its port as itself, and leaves a request without origin, no browser’s, to its right', () => {
    expect(isSameOrigin('http://localhost:4242', 4242)).toBe(true);
    expect(isSameOrigin('http://127.0.0.1:4242', 4242)).toBe(true);
    expect(isSameOrigin('http://localhost:4243', 4242)).toBe(false);
    expect(isSameOrigin(undefined, 4242)).toBe(true);
  });
});

/** The status of a GET whose Host header is the one given: fetch does not let a test choose it. */
function statusAddressedTo(url: string, host: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const sent = request(url, { headers: { host } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    sent.on('error', reject);
    sent.end();
  });
}

describe('the host a request to the served report is addressed to', () => {
  // A page whose domain is rebound onto 127.0.0.1 reaches the server, but its requests still name that domain.
  it('refuses a request addressed to another host name, as a page that rebound its domain sends', async () => {
    const url = await serve(await freePort());

    expect(await statusAddressedTo(url, `attacker.example:${new URL(url).port}`)).toBe(403);
  });

  // A forwarded port (an SSH tunnel, a remote editor) reaches the server under another port of localhost.
  it('answers a request addressed to localhost or 127.0.0.1, whatever the port', async () => {
    const url = await serve(await freePort());

    expect([await statusAddressedTo(url, 'localhost:9999'), await statusAddressedTo(url, '127.0.0.1')]).toEqual([200, 200]);
  });
});

describe('the settings written from the report', () => {
  function serveWithSettings(written: [string, string | undefined][]): Promise<string> {
    return new Promise((resolve) => {
      servers.push(
        serveReport(() => 'page', resolve, {
          access,
          settings: (key, value) => {
            if (key === 'port' && value === '80') return 'Invalid port "80"';
            written.push([key, value]);
            return undefined;
          },
        }),
      );
    });
  }

  it('writes a setting the report sends, and answers the refusal of an invalid one', async () => {
    const written: [string, string | undefined][] = [];
    const url = await serveWithSettings(written);
    const post = (body: object) => fetch(new URL('/settings', url), { method: 'POST', headers: WITH_A_RIGHT, body: JSON.stringify(body) });

    expect((await post({ key: 'locale', value: 'fr' })).status).toBe(204);
    const refused = await post({ key: 'port', value: '80' });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe('Invalid port "80"');
    expect(written).toEqual([['locale', 'fr']]);
  });

  it('answers 400 to a body that is no JSON object, and writes nothing', async () => {
    const written: [string, string | undefined][] = [];
    const url = await serveWithSettings(written);

    const response = await fetch(new URL('/settings', url), { method: 'POST', headers: WITH_A_RIGHT, body: 'not json' });

    expect(response.status).toBe(400);
    expect(written).toEqual([]);
  });

  it('answers 500 when the settings cannot be written, and goes on serving', async () => {
    const url = await new Promise<string>((resolve) => {
      servers.push(
        serveReport(() => 'page', resolve, {
          access,
          settings: () => {
            throw new Error('the settings file is read-only');
          },
        }),
      );
    });

    const response = await fetch(new URL('/settings', url), { method: 'POST', headers: WITH_A_RIGHT, body: '{"key":"locale","value":"fr"}' });

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('the settings file is read-only');
    expect((await fetch(url)).status).toBe(200);
  });

  it('refuses a setting sent from another origin', async () => {
    const written: [string, string | undefined][] = [];
    const url = await serveWithSettings(written);

    const response = await fetch(new URL('/settings', url), { method: 'POST', headers: { ...WITH_A_RIGHT, origin: 'https://evil.example' }, body: '{"key":"locale","value":"fr"}' });

    expect(response.status).toBe(403);
    expect(written).toEqual([]);
  });
});
