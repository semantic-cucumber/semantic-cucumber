import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runHistory, type HistoryDependencies } from '../../../../src/entry-points/cli/commands/history-command';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { HubRefused } from '../../../../src/workspace/sharing/hub-refused';
import type { GitRun } from '../../../../src/workspace/history/git-run';
import { frozenModel, snapshot } from '../../../workspace/history/history-fixtures';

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
    newer: undefined,
    history: new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'history-command-'))),
    project: { path: '/work/shop', name: 'shop' },
    place: { repository: '/work', root: '/work/shop' },
    git,
    measuredBy: () => ({ kind: 'local', id: 'machine-1' }),
    analyse: (at) => (at.root.endsWith('shop') ? frozenModel({ execution: undefined }) : undefined),
    now: new Date('2026-10-06T20:00:00Z'),
    ...overrides,
  };
  const code = runHistory(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, dependencies);
  return { code, out, err };
}

describe('semantic-cucumber history on a machine a later version wrote on', () => {
  it.each([['publish'], ['backfill']])('neither reads nor writes its results with %s, and says to update', (action) => {
    expect(played([action], { newer: 'store', history: undefined })).toMatchObject({ code: 2, out: [], err: [expect.stringMatching(/results kept on this machine.*Update semantic-cucumber/)] });
  });

  // Published from an unread list of projects, an application would lose all its services but this one.
  it('publishes nothing when the list of projects is the one it cannot read', () => {
    expect(played(['publish'], { newer: 'registry' })).toMatchObject({ code: 2, out: [], err: [expect.stringMatching(/registry of this machine.*Update semantic-cucumber/)] });
    expect(played(['backfill'], { newer: 'registry' }).code).toBe(0);
  });
});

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

  it('does not measure again a commit a scoped project already measured under its id', () => {
    const history = new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'history-command-')));
    // '@demo/shop': leading @ dropped, '/' becomes a dash.
    history.record('demo-shop', snapshot({ at: '2026-10-01T12:00:00.000Z' }, { commit: 'c1', branch: 'main' }));

    played(['backfill', '--since', '30'], { history, project: { path: '/work/shop', name: '@demo/shop' } });

    expect(history.track('demo-shop', 'main').map((point) => point.revision.commit).sort()).toEqual(['c1', 'c2']);
  });

  it('refuses where the history is not kept, outside a project, or outside a repository', () => {
    expect(played(['backfill'], { history: undefined }).err[0]).toMatch(/^The history is not kept here/);
    expect(played(['backfill'], { project: undefined }).err[0]).toMatch(/^No project here/);
    expect(played(['backfill'], { git: () => null }).err[0]).toMatch(/^The project is in no git repository/);
  });

  it('says how to use it', () => {
    expect(played([]).err).toEqual(['Usage: semantic-cucumber history backfill [--since <days>] | history publish [--pages | --no-pages] [--same-project <address>] | history collect --into <group>/<repository> [<folders>]']);
    expect(played(['backfill', '--since', 'soon']).err).toEqual(['--since takes a number of days, such as 90.']);
  });
});

const KEPT_PAGES = { outcome: 'published', left: false, served: true } as const;

describe('semantic-cucumber history publish', () => {
  const target = { url: 'git@gitlab.com:team/shop-semantic.git', descriptor: { kind: 'application' as const, name: 'Marketplace' }, projects: ['orders', 'inventory'] };

  it('publishes with the address a person says is that of the same project', () => {
    const asked: unknown[] = [];
    const hub = { target, publish: (_target: unknown, given: { readonly sameProjectAt: string | undefined }) => (asked.push(given.sameProjectAt), { pushed: true, projects: 1, pages: KEPT_PAGES }) };

    expect(played(['publish', '--same-project', 'git@example.com:shop/moved.git'], { hub }).code).toBe(0);

    expect(asked).toEqual(['git@example.com:shop/moved.git']);
  });

  it('sends the projects of the application to its repository, and says so', () => {
    const sent: unknown[] = [];
    const { code, out } = played(['publish'], { hub: { target, publish: (to) => (sent.push(to), { pushed: true, projects: 2, commit: 'abc', pages: KEPT_PAGES }) } });

    expect(code).toBe(0);
    expect(sent).toEqual([target]);
    expect(out).toEqual(['Publishing Marketplace to git@gitlab.com:team/shop-semantic.git: 2 projects…', 'Published: 2 projects in git@gitlab.com:team/shop-semantic.git.']);
  });

  it('says when the repository already holds it all', () => {
    expect(played(['publish'], { hub: { target, publish: () => ({ pushed: false, projects: 2, pages: KEPT_PAGES }) } }).out.at(-1)).toBe('Nothing new to publish: git@gitlab.com:team/shop-semantic.git already holds it all.');
  });

  it('sends the choice of the pages given, and none otherwise', () => {
    const asked: unknown[] = [];
    const hub = { target, publish: (_target: unknown, { pages }: { readonly pages: boolean | undefined }) => (asked.push(pages), { pushed: true, projects: 2, pages: KEPT_PAGES }) };
    for (const options of [[], ['--pages'], ['--no-pages']]) played(['publish', ...options], { hub });

    expect(asked).toEqual([undefined, true, false]);
  });

  it('shows the repository without the credentials its address holds', () => {
    const reached = { ...target, url: 'https://agent:s3cr3t@host/team/results.git' };

    const { out } = played(['publish'], { hub: { target: reached, publish: () => ({ pushed: true, projects: 2, commit: 'abc', pages: KEPT_PAGES }) } });

    expect(out.filter((line) => line.includes('https://host/team/results.git'))).toHaveLength(2);
    expect(out.join('\n')).not.toContain('s3cr3t');
    const unchanged = played(['publish'], { hub: { target: reached, publish: () => ({ pushed: false, projects: 2, pages: KEPT_PAGES }) } });
    const refusedAddress = played(['publish'], { hub: { refusedAddress: 'https://agent:s3cr3t@host/not a path', publish: () => ({ pushed: false, projects: 0, pages: KEPT_PAGES }) } });
    expect([...unchanged.out, ...refusedAddress.err].join('\n')).toContain('https://host/not a path');
    expect([...unchanged.out, ...refusedAddress.err].join('\n')).not.toContain('s3cr3t');
  });

  it('refuses two answers at once, publishing nothing', () => {
    const asked: unknown[] = [];
    const { code, err } = played(['publish', '--pages', '--no-pages'], { hub: { target, publish: () => (asked.push('sent'), { pushed: true, projects: 2, pages: KEPT_PAGES }) } });

    expect(code).toBe(2);
    expect(err).toEqual(['--pages and --no-pages contradict each other. Give one of them.']);
    expect(asked).toEqual([]);
  });

  it('says what became of the pages, after the publication', () => {
    const { out } = played(['publish', '--no-pages'], { hub: { target, publish: () => ({ pushed: true, projects: 2, pages: { outcome: 'first-declined', left: true, served: true } }) } });

    expect(out.slice(2)).toEqual([translate('hub.pages.declined'), translate('hub.pages.left')]);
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

    expect(code).toBe(2);
    expect(err).toEqual(['Nothing published. This repository holds something else (application Billing): nothing was written. Create an empty repository, or choose the one meant for Marketplace.']);
  });

  it("follows the refusal with git's own words, which tell the server's reason", () => {
    const { code, err } = played(['publish'], {
      hub: {
        target,
        publish: () => {
          throw new HubRefused('protected-branch', 'remote: GitLab: You are not allowed to push code to protected branches on this project.\n ! [remote rejected] HEAD -> main (pre-receive hook declined)');
        },
      },
    });

    expect(err).toEqual([
      "Nothing published. The repository's branch is protected, and the account that publishes may not push to it. Allow that account, or the CI job's token, to push to the branch, then try again. git's message below gives the server's words.",
      '  remote: GitLab: You are not allowed to push code to protected branches on this project.',
      '   ! [remote rejected] HEAD -> main (pre-receive hook declined)',
    ]);
    expect(code).toBe(3);
  });

  it('says the address the project declares is refused, and what to write instead', () => {
    const { code, err } = played(['publish'], { hub: { refusedAddress: 'git@gitlab.com:team/shop;id', publish: () => ({ pushed: true, projects: 0, pages: KEPT_PAGES }) } });

    expect(code).toBe(2);
    expect(err).toEqual([
      'shop declares in semantic-cucumber.json the repository "git@gitlab.com:team/shop;id", which is not a git address the library accepts. Write an SSH or HTTPS address, such as git@gitlab.com:team/shop-semantic.git, or associate a repository from the report.',
    ]);
  });

  it('says where to associate a repository when the project declares none', () => {
    const { code, err } = played(['publish'], { hub: { publish: () => ({ pushed: true, projects: 0, pages: KEPT_PAGES }) } });

    expect(code).toBe(2);
    expect(err[0]).toContain("shop declares no repository to publish to: associate one from its application's page");
  });
});
