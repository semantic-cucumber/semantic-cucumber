import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runServerCommand } from '../../../../src/entry-points/cli/commands/server-command';

function play(argv: string[], running: boolean) {
  const out: string[] = [];
  const err: string[] = [];
  const stopped: number[] = [];
  const promise = runServerCommand(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, {
    port: 4242,
    translate: createTranslator(CATALOGS.en, 'en'),
    find: async () => (running ? { port: 4243, identity: { product: 'semantic-cucumber', version: '1.2.0', pid: 77, projects: ['/work/back'] } } : undefined),
    stop: async (port) => (stopped.push(port), []),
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
      foreground: () => served,
    }).then((code) => (ended = code));

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ended).toBeUndefined();

    stop();
    await command;
    expect(ended).toBe(0);
  });
});
