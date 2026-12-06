import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STOP_MESSAGE } from '../../../../src/entry-points/cli/environment/run-environment';
import { delegatedRunner, linesOf } from '../../../../src/entry-points/server/runs/delegated-run';
import { launchOf } from '../../../../src/workspace/registry/project-launch';

let project: string;

beforeEach(() => {
  project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-delegated-')));
  fs.mkdirSync(path.join(project, 'features'));
  // Stands for the project's own command line: says where it ran, with what, and how it was asked.
  fs.writeFileSync(
    path.join(project, 'cli.js'),
    "console.log(JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), live: process.env.SEMANTIC_CUCUMBER_LIVE_SCENARIOS })); process.exit(process.argv.includes('--fail') ? 1 : 0);",
  );
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

describe('a run started from a project page', () => {
  it('runs the project’s own command, in its folder, with its node, its scenarios streamed to the page', async () => {
    const lines: string[] = [];
    const runner = delegatedRunner(launchOf(project, { root: 'features', rootGiven: true }), (folder) => path.join(folder, 'cli.js'));

    const success = await runner.run((line) => lines.push(line));

    expect(success).toBe(true);
    expect(JSON.parse(lines.join(''))).toEqual({ cwd: project, argv: ['run', '--root', path.join(project, 'features'), '--no-serve'], live: '1' });
  });

  // 064: the page prints text, where an escape code would show as such.
  it('asks the project’s run for plain text, even when the shell forces colour', async () => {
    fs.writeFileSync(path.join(project, 'colour.js'), 'console.log(JSON.stringify({ no: process.env.NO_COLOR, force: process.env.FORCE_COLOR ?? null }));');
    const lines: string[] = [];
    const forced = process.env.FORCE_COLOR;
    process.env.FORCE_COLOR = '1';
    try {
      await delegatedRunner(launchOf(project, { root: 'features', rootGiven: true }), (folder) => path.join(folder, 'colour.js')).run((line) => lines.push(line));
    } finally {
      if (forced === undefined) delete process.env.FORCE_COLOR;
      else process.env.FORCE_COLOR = forced;
    }

    expect(JSON.parse(lines.join(''))).toEqual({ no: '1', force: null });
  });

  it('fails when the project’s run fails', async () => {
    const launch = { ...launchOf(project, { root: project, rootGiven: false }), runArguments: ['--fail'] };

    expect(await delegatedRunner(launch, (folder) => path.join(folder, 'cli.js')).run(() => undefined)).toBe(false);
  });
});

describe('a run stopped from its page', () => {
  // Stands for a run that, interrupted as by Ctrl-C or asked by the server, tears its environment down before it ends.
  const slowCli = (folder: string): string => {
    const file = path.join(folder, 'slow.js');
    fs.writeFileSync(
      file,
      "const down = (how) => { console.log('tearing down, ' + how); process.exit(130); };" +
        "process.on('SIGINT', () => down('interrupted'));" +
        `process.on('message', (message) => { if (message === ${JSON.stringify(STOP_MESSAGE)}) down('asked'); });` +
        "console.log('started'); setInterval(() => undefined, 1000);",
    );
    return file;
  };

  async function stopped(platform: NodeJS.Platform): Promise<{ success: boolean; output: string }> {
    const lines: string[] = [];
    const runner = delegatedRunner(launchOf(project, { root: project, rootGiven: false }), slowCli, platform);
    const run = runner.run((line) => lines.push(line));
    await new Promise((resolve) => setTimeout(resolve, 300));
    runner.stop?.(false);
    return { success: await run, output: lines.join('') };
  }

  // A signal would end it on the spot there: its dev server outlived it and answered the next run's health.
  it('is asked over its channel on Windows, and tears down before it ends', async () => {
    expect(await stopped('win32')).toEqual({ success: false, output: 'started\ntearing down, asked\n' });
  });

  it.skipIf(process.platform === 'win32')('is interrupted as by Ctrl-C elsewhere, and tears down before it ends', async () => {
    expect(await stopped('darwin')).toEqual({ success: false, output: 'started\ntearing down, interrupted\n' });
  });

  it('is ended at once when forced, with no time to tear down', async () => {
    const lines: string[] = [];
    const runner = delegatedRunner(launchOf(project, { root: project, rootGiven: false }), slowCli);
    const run = runner.run((line) => lines.push(line));
    await new Promise((resolve) => setTimeout(resolve, 300));

    runner.stop?.(true);

    expect(await run).toBe(false);
    expect(lines.join('')).toBe('started\n');
  });
});

describe('the output of a run, as the page reads it', () => {
  it('comes in whole lines, whatever the chunks the stream cut it in', () => {
    const lines: string[] = [];
    const stream = linesOf((line) => lines.push(line));

    stream.push('Raising the env');
    stream.push('ironment…\n@@FAIL@@{"step":');
    stream.push('"up"}\nlast words');
    stream.flush();

    expect(lines).toEqual(['Raising the environment…\n', '@@FAIL@@{"step":"up"}\n', 'last words']);
  });
});

describe('the command line of a project', () => {
  it('is the bin of the library the project installed, its exports map notwithstanding', async () => {
    const { projectCli } = await import('../../../../src/entry-points/server/runs/delegated-run');
    const library = path.join(project, 'node_modules', '@semantic-cucumber', 'cucumber');
    fs.mkdirSync(library, { recursive: true });
    fs.writeFileSync(path.join(library, 'package.json'), JSON.stringify({ name: '@semantic-cucumber/cucumber', exports: { '.': './index.js' } }));
    fs.writeFileSync(path.join(project, 'package.json'), '{}');

    expect(projectCli(project)).toBe(path.join(library, 'bin', 'semantic-cucumber.js'));
  });
});
