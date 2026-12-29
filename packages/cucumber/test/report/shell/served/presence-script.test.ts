import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ServerAccess } from '../../../../src/entry-points/server/access/server-access';
import { PAGE_KEY_NAME } from '../../../../src/report/shell/served/page-right';
import { presenceScript } from '../../../../src/report/shell/served/presence-script';

const words = { waiting: 'waiting', reopen: 'open it again' };

/** A tab whose server answers these presences in turn; what it does, and what it says, once it has read them all. */
async function tab(answers: readonly ({ readonly pid: number; readonly stamp: number } | 'down')[], { key, server }: { readonly key?: string; readonly server: ServerAccess }) {
  const waiting = [...answers];
  let reloads = 0;
  let banner: { textContent: string } | undefined;
  const beats: (() => void)[] = [];
  const context = {
    TextEncoder,
    crypto: webcrypto,
    location: { pathname: '/projects/orders/', reload: () => (reloads += 1) },
    localStorage: { getItem: (name: string) => (name === PAGE_KEY_NAME ? (key ?? null) : null) },
    document: {
      hidden: false,
      querySelector: () => ({}),
      addEventListener: () => undefined,
      createElement: () => (banner = { textContent: '', setAttribute: () => undefined, style: {} } as unknown as { textContent: string }),
      body: { appendChild: () => undefined },
    },
    setTimeout: (beat: () => void) => beats.push(beat),
    clearTimeout: () => undefined,
    fetch: async (address: string) => {
      const challenge = /page-proof\/(.*)$/.exec(address)?.[1];
      if (challenge !== undefined) return { ok: true, json: async () => ({ proof: server.pageProof(challenge) }) };
      const answer = waiting.shift();
      if (answer === undefined || answer === 'down') throw new TypeError('Failed to fetch');
      return { ok: true, status: 200, json: async () => answer };
    },
  };
  vm.runInNewContext(presenceScript(words, true).replace(/^<script>|<\/script>$/g, ''), context);
  for (const _ of answers) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (reloads === 0 && waiting.length > 0) beats.pop()?.();
  }
  return { reloads, said: banner?.textContent };
}

const keyOf = (server: ServerAccess): string => server.pageKeyFor(server.ticket())!;

describe('an open tab that follows the server', () => {
  it('reloads after a run, when the server proves it is the one that opened it', async () => {
    const server = new ServerAccess();

    expect(await tab([{ pid: 1, stamp: 1 }, { pid: 1, stamp: 2 }], { key: keyOf(server), server })).toEqual({ reloads: 1, said: undefined });
  });

  // A program that took the port of a stopped server would run its own page at this address, and get the next key.
  it('never reloads for another program that answers on the port of its server', async () => {
    const mine = new ServerAccess();
    const another = new ServerAccess();

    expect(await tab([{ pid: 1, stamp: 1 }, 'down', { pid: 2, stamp: 1 }], { key: keyOf(mine), server: another })).toEqual({ reloads: 0, said: 'open it again' });
  });

  it('says to open it again rather than reload when it holds no key to recognise the server with', async () => {
    expect(await tab([{ pid: 1, stamp: 1 }, { pid: 1, stamp: 2 }], { server: new ServerAccess() })).toEqual({ reloads: 0, said: 'open it again' });
  });

  it('does nothing while nothing changed', async () => {
    const server = new ServerAccess();

    expect(await tab([{ pid: 1, stamp: 1 }, { pid: 1, stamp: 1 }], { key: keyOf(server), server })).toEqual({ reloads: 0, said: undefined });
  });
});
