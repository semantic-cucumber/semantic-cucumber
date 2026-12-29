import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { UnprovenServer } from '../../../../src/entry-points/server/access/server-client';
import { runServerCommand } from '../../../../src/entry-points/cli/commands/server-command';

function play(argv: string[], running: boolean, { unproven, stops = true }: { readonly unproven?: UnprovenServer; readonly stops?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const stopped: number[] = [];
  const promise = runServerCommand(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, {
    port: 4242,
    translate: createTranslator(CATALOGS.en, 'en'),
    find: async () => (running ? { port: 4243, identity: { product: 'semantic-cucumber', version: '1.2.0', protocol: 1, pid: 77, projects: ['/work/back'] } } : undefined),
    stop: async (port) => (stopped.push(port), stops ? [] : undefined),
    unproven: async () => unproven,
    foreground: async () => {
      out.push('foreground');
    },
  });
  return promise.then((code) => ({ code, out: out.join('\n'), err: err.join('\n'), stopped }));
}

describe('semantic-cucumber server', () => {
  it('says which server runs, where, and what it serves — past the port when it was taken', async () => {
    const { out } = await play([], true);

    expect(out).toContain('runs on port 4243 (pid 77, version 1.2.0)');
    expect(out).toContain('  /work/back');
  });

  it('says when none runs', async () => {
    expect((await play([], false)).out).toContain('No semantic-cucumber server runs on port 4242');
  });

  it('stops the server', async () => {
    const { out, stopped } = await play(['stop'], true);

    expect(stopped).toEqual([4243]);
    expect(out).toBe('The server on port 4243 (pid 77) is stopped.');
  });

  it('says the server did not stop, and fails, when it refuses', async () => {
    const { code, out, err } = await play(['stop'], true, { stops: false });

    expect(code).toBe(3);
    expect(out).toBe('');
    expect(err).toBe('The server on port 4243 (pid 77) did not stop.');
  });

  it('says a server too old to prove itself holds the port, and asks nothing of it', async () => {
    const { code, err, stopped } = await play(['stop'], false, { unproven: { kind: 'former', version: '0.1.1' } });

    expect(code).toBe(3);
    expect(err).toContain('A server of version 0.1.1 holds port 4242.');
    expect(stopped).toEqual([]);
  });

  it('never calls old a server that belongs to another account', async () => {
    const stopping = await play(['stop'], false, { unproven: { kind: 'foreign' } });
    const status = await play([], false, { unproven: { kind: 'foreign' } });

    expect(stopping.code).toBe(3);
    expect(stopping.err).toContain('A semantic-cucumber server that is not yours holds port 4242.');
    expect(status.out).toBe(stopping.err);
  });

  it('runs the server in this process with --foreground, as the detached one does', async () => {
    expect((await play(['--foreground'], false)).out).toBe('foreground');
  });

  it('ends a foreground server with 0 once the server has stopped, not before', async () => {
    let stop = (): void => undefined;
    const served = new Promise<void>((resolve) => (stop = resolve));
    let ended: number | undefined;
    const command = runServerCommand(['--foreground'], { out: () => undefined, err: () => undefined }, {
      port: 4242,
      translate: createTranslator(CATALOGS.en, 'en'),
      find: async () => undefined,
      stop: async () => [],
      unproven: async () => undefined,
      foreground: () => served,
    }).then((code) => (ended = code));

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ended).toBeUndefined();

    stop();
    await command;
    expect(ended).toBe(0);
  });
});
