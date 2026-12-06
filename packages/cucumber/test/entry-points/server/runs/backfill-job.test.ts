import { describe, expect, it } from 'vitest';
import { BackfillJob, type BackfillCommand } from '../../../../src/entry-points/server/runs/backfill-job';
import { launchOf } from '../../../../src/workspace/registry/project-launch';

/** A command the test ends when it wants, having said the lines it was given. */
function command(): { run: BackfillCommand; say: (line: string, error?: boolean) => void; end: (ended: boolean) => Promise<void> } {
  let say: (line: string, error?: boolean) => void = () => undefined;
  let end: (ended: boolean) => void = () => undefined;
  return {
    run: (_launch, onLine) => new Promise((resolve) => ((say = onLine), (end = resolve))),
    say: (line, error) => say(line, error),
    end: async (ended) => {
      end(ended);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

const launch = launchOf('/work/shop', { root: '.', rootGiven: false });

describe('the rebuilding of a past started from the page', () => {
  it('follows the command by the rank of each commit, whatever its language', async () => {
    const fake = command();
    const job = new BackfillJob(launch, fake.run);

    expect(job.start()).toBe(true);
    fake.say('Reconstruction de l’historique de main depuis git : 58 commits depuis le 2026-07-08, un par jour.\n');
    fake.say('  12/58  2026-07-21  c0ffee1  Cover the refunds\n');

    expect(job.status()).toEqual({ state: 'running', done: 12, total: 58 });
    await fake.end(true);
    expect(job.status()).toEqual({ state: 'done', done: 12, total: 58 });
  });

  it('is not started twice', () => {
    const job = new BackfillJob(launch, command().run);

    job.start();

    expect(job.start()).toBe(false);
  });

  it('says it failed when the command did', async () => {
    const fake = command();
    const job = new BackfillJob(launch, fake.run);

    job.start();
    await fake.end(false);

    expect(job.status().state).toBe('failed');
  });

  it('says why it failed by the first error the command gave, not the advice that follows it', async () => {
    const fake = command();
    const job = new BackfillJob(launch, fake.run);

    job.start();
    fake.say('Rebuilding the history of main from git…\n');
    fake.say('Unknown command: history\n', true);
    fake.say('semantic-cucumber --help lists the commands.\n', true);
    await fake.end(false);

    expect(job.status()).toEqual({ state: 'failed', done: 0, total: 0, reason: 'Unknown command: history' });
  });

  it('says why it failed by the last thing the command said, when it gave no error', async () => {
    const fake = command();
    const job = new BackfillJob(launch, fake.run);

    job.start();
    fake.say('  1/3  2026-09-01  c0ffee1  Start\n');
    fake.say('Not a git repository.\n');
    await fake.end(false);

    expect(job.status()).toEqual({ state: 'failed', done: 1, total: 3, reason: 'Not a git repository.' });
  });

  it('says why it could not even start the command', async () => {
    const job = new BackfillJob(launch, () => Promise.reject(new Error('spawn node ENOENT')));

    job.start();
    await Promise.resolve();
    await Promise.resolve();

    expect(job.status()).toEqual({ state: 'failed', done: 0, total: 0, reason: 'spawn node ENOENT' });
  });
});
