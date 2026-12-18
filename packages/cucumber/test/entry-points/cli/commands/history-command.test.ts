import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runHistory, type HistoryDependencies } from '../../../../src/entry-points/cli/commands/history-command';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { HubRefused } from '../../../../src/workspace/sharing/hub-refused';
import type { GitRun } from '../../../../src/workspace/history/git-run';
import { frozenModel } from '../../../workspace/history/history-fixtures';

const translate = createTranslator(CATALOGS.en, 'en');
const git: GitRun = (args) => {
  if (args.join(' ') === 'rev-parse --abbrev-ref HEAD') return 'main\n';
  if (args[0] === 'log') return 'c2\t2026-10-05T12:00:00Z\tCancel an order\nc1\t2026-10-01T12:00:00Z\tPlace an order';
  return '';
};

function played(argv: string[], overrides: Partial<HistoryDependencies> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const dependencies: HistoryDependencies = {
    translate,
    history: new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'history-command-'))),
    project: { path: '/work/shop', name: 'shop' },
    place: { repository: '/work', root: '/work/shop' },
    git,
    analyse: (at) => (at.root.endsWith('shop') ? frozenModel({ execution: undefined }) : undefined),
    now: new Date('2026-10-06T20:00:00Z'),
    ...overrides,
  };
  const code = runHistory(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, dependencies);
  return { code, out, err };
}

describe('semantic-cucumber history backfill', () => {
  it('rebuilds the past of the branch, one line per commit, then says how many points it added', () => {
    const { code, out } = played(['backfill', '--since', '30']);

    expect(code).toBe(0);
    expect(out[0]).toBe('Rebuilding the history of main from git: 2 commits since 2026-09-06, one a day.');
    expect(out[1]).toBe('  1/2  2026-10-01  c1  Place an order');
    expect(out.at(-1)).toBe('2 points added to the history of shop. The curves show them on the home page.');
  });

  it('says when every day is already measured', () => {
    const history = new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'history-command-')));
    played(['backfill'], { history });

    expect(played(['backfill'], { history }).out).toEqual(['Nothing to rebuild on main: every day since 2026-07-08 is already measured.']);
  });

  it('refuses where the history is not kept, outside a project, or outside a repository', () => {
    expect(played(['backfill'], { history: undefined }).err[0]).toMatch(/^The history is not kept here/);
    expect(played(['backfill'], { project: undefined }).err[0]).toMatch(/^No project here/);
    expect(played(['backfill'], { git: () => null }).err[0]).toMatch(/^The project is in no git repository/);
  });

  it('says how to use it', () => {
    expect(played([]).err).toEqual(['Usage: semantic-cucumber history backfill [--since <days>] | history publish | history collect --into <group>/<repository> [<folders>]']);
    expect(played(['backfill', '--since', 'soon']).err).toEqual(['--since takes a number of days, such as 90.']);
  });
});

describe('semantic-cucumber history publish', () => {
  const target = { url: 'git@gitlab.com:team/shop-semantic.git', descriptor: { kind: 'application' as const, name: 'Marketplace' }, projects: ['orders', 'inventory'] };

  it('sends the projects of the application to its repository, and says so', () => {
    const sent: unknown[] = [];
    const { code, out } = played(['publish'], { hub: { target, publish: (to) => (sent.push(to), { pushed: true, projects: 2, commit: 'abc' }) } });

    expect(code).toBe(0);
    expect(sent).toEqual([target]);
    expect(out).toEqual(['Publishing Marketplace to git@gitlab.com:team/shop-semantic.git: 2 projects…', 'Published: 2 projects in git@gitlab.com:team/shop-semantic.git.']);
  });

  it('says when the repository already holds it all', () => {
    expect(played(['publish'], { hub: { target, publish: () => ({ pushed: false, projects: 2 }) } }).out.at(-1)).toBe('Nothing new to publish: git@gitlab.com:team/shop-semantic.git already holds it all.');
  });

  it('tells what to do when the repository refuses', () => {
    const { code, err } = played(['publish'], {
      hub: {
        target,
        publish: () => {
          throw new HubRefused('holds-another', 'application Billing');
        },
      },
    });

    expect(code).toBe(1);
    expect(err).toEqual(['Nothing published. This repository holds something else (application Billing): nothing was written. Create an empty repository, or choose the one meant for Marketplace.']);
  });

  it('says the address the project declares is refused, and what to write instead', () => {
    const { code, err } = played(['publish'], { hub: { refusedAddress: 'git@gitlab.com:team/shop;id', publish: () => ({ pushed: true, projects: 0 }) } });

    expect(code).toBe(1);
    expect(err).toEqual([
      'shop declares in semantic-cucumber.json the repository "git@gitlab.com:team/shop;id", which is not a git address the library accepts. Write an SSH or HTTPS address, such as git@gitlab.com:team/shop-semantic.git, or associate a repository from the report.',
    ]);
  });

  it('says where to associate a repository when the project declares none', () => {
    const { code, err } = played(['publish'], { hub: { publish: () => ({ pushed: true, projects: 0 }) } });

    expect(code).toBe(1);
    expect(err[0]).toContain("shop declares no repository to publish to: associate one from its application's page");
  });
});
