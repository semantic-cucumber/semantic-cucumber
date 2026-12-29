import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runEnvironmentCommand } from '../../../../src/entry-points/cli/commands/env-command';
import { EnvironmentSessionFile, type EnvironmentSession } from '../../../../src/entry-points/cli/environment/environment-session';

const translate = createTranslator(CATALOGS.en, 'en');

const session = (project: string): EnvironmentSession => ({
  project,
  stack: 'mysql',
  composeProject: 'orders',
  configuration: 'c',
  startedAt: 0,
  lastRunAt: 0,
  variables: {},
});

describe('semantic-cucumber env down', () => {
  let folder: string;
  let sessions: EnvironmentSessionFile;
  let stopped: EnvironmentSession[];
  const lines: string[] = [];
  const console = { out: (line: string) => lines.push(line), err: (line: string) => lines.push(line) };

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-env-'));
    sessions = new EnvironmentSessionFile(path.join(folder, 'environment.json'));
    stopped = [];
    lines.length = 0;
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  const run = (argv: string[], project = '/work/orders') =>
    runEnvironmentCommand(argv, console, {
      translate,
      sessions,
      project,
      stop: async (kept) => {
        stopped.push(kept);
      },
      watch: async () => undefined,
    });

  it('stops the environment kept for this project, at once', async () => {
    sessions.write(session('/work/orders'));

    expect(await run(['down'])).toBe(0);

    expect(stopped.map((kept) => kept.project)).toEqual(['/work/orders']);
    expect(sessions.read()).toBeUndefined();
    expect(lines.join('\n')).toContain('stopped');
  });

  it('says so when no environment is kept, and succeeds', async () => {
    expect(await run(['down'])).toBe(0);
    expect(stopped).toEqual([]);
    expect(lines.join('\n')).toContain('No environment is kept');
  });

  it('leaves the environment of another project alone, and names it', async () => {
    sessions.write(session('/work/shipping'));

    expect(await run(['down'])).toBe(0);

    expect(stopped).toEqual([]);
    expect(sessions.read()?.project).toBe('/work/shipping');
    expect(lines.join('\n')).toContain('/work/shipping');
  });

  it('watches the kept environment in this process with watch --foreground, until the watch is over', async () => {
    const watched: string[] = [];
    const watch = async (): Promise<void> => {
      await Promise.resolve();
      watched.push('over');
    };

    const code = await runEnvironmentCommand(['watch', '--foreground'], console, { translate, sessions, project: '/work/orders', stop: async () => undefined, watch });

    expect(code).toBe(0);
    expect(watched).toEqual(['over']);
  });

  it('refuses another subcommand, with the one it knows', async () => {
    expect(await run(['up'])).toBe(2);
    expect(lines.join('\n')).toContain('env down');
  });
});
