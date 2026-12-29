import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ciGuideOf } from '../../../../src/workspace/sharing/ci/ci-guide';
import { gitWithoutPrompt } from '../../../../src/workspace/sharing/git-runner';
import { scratch } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const RESULTS = 'git@gitlab.com:team/ti-results.git';

/** A repository of two services, cloned from GitLab, as the user works in it. */
function shop(): { orders: string; inventory: string; checkout: string } {
  const checkout = path.join(root, 'shop');
  for (const service of ['orders', 'inventory']) fs.mkdirSync(path.join(checkout, service), { recursive: true });
  fs.writeFileSync(path.join(checkout, 'inventory', 'semantic-cucumber.json'), JSON.stringify({ reports: 'out/reports', env: { vars: { PORT: 3001 } } }));
  execFileSync('git', ['init', '--quiet', checkout]);
  execFileSync('git', ['remote', 'add', 'origin', 'git@gitlab.com:team/shop.git'], { cwd: checkout });
  return { orders: path.join(checkout, 'orders'), inventory: path.join(checkout, 'inventory'), checkout: fs.realpathSync(checkout) };
}

describe('what the guide shows', () => {
  it('has one pipeline to wire for the services of one repository, with where each keeps its reports', () => {
    const { orders, inventory, checkout } = shop();

    const guide = ciGuideOf({ url: RESULTS, pages: true }, [{ name: 'orders', path: orders }, { name: 'inventory', path: inventory }], gitWithoutPrompt);

    expect(guide?.results).toEqual({ host: 'gitlab.com', path: 'team/ti-results' });
    expect(guide?.repositories).toEqual([
      {
        root: checkout,
        name: 'team/shop',
        project: { host: 'gitlab.com', path: 'team/shop' },
        projects: ['orders', 'inventory'],
        reports: ['orders/reports/', 'inventory/out/reports/'],
        state: { exists: false, publishes: false, outdated: false, reportsMissing: ['orders/reports/', 'inventory/out/reports/'], jobs: [] },
      },
    ]);
  });

  it('reads the files alone, never the results repository: the page opens at once', () => {
    const { orders } = shop();
    const asked: string[][] = [];

    ciGuideOf({ url: RESULTS, pages: true }, [{ name: 'orders', path: orders }], (args, cwd) => (asked.push([...args]), gitWithoutPrompt(args, cwd)));

    expect(asked.some((args) => args.includes(RESULTS))).toBe(false);
  });

  it('is none for a results repository neither on GitLab nor on GitHub', () => {
    const { orders } = shop();

    expect(ciGuideOf({ url: 'git@bitbucket.org:team/ti-results.git', pages: true }, [{ name: 'orders', path: orders }], gitWithoutPrompt)).toBeUndefined();
  });
});

/** A repository of two services, cloned from GitHub, its tests workflow uploading the reports of one of them. */
function githubShop(): { orders: string; inventory: string; checkout: string } {
  const checkout = path.join(root, 'github-shop');
  for (const service of ['orders', 'inventory']) fs.mkdirSync(path.join(checkout, service), { recursive: true });
  fs.mkdirSync(path.join(checkout, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(checkout, '.github', 'workflows', 'ti.yml'), 'name: Integration tests\njobs:\n  ti:\n    steps:\n      - with:\n          path: orders/reports/\n');
  fs.writeFileSync(path.join(checkout, '.npmrc'), '@semantic-cucumber:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}\n');
  execFileSync('git', ['init', '--quiet', checkout]);
  execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:team/shop.git'], { cwd: checkout });
  return { orders: path.join(checkout, 'orders'), inventory: path.join(checkout, 'inventory'), checkout: fs.realpathSync(checkout) };
}

describe('what the guide shows for a results repository on GitHub', () => {
  const GITHUB_RESULTS = 'git@github.com:team/ti-results.git';

  it('wires the code repository on GitHub, with the reports its workflows do not upload yet and the token its .npmrc reads', () => {
    const { orders, inventory, checkout } = githubShop();

    const guide = ciGuideOf({ url: GITHUB_RESULTS, pages: true }, [{ name: 'orders', path: orders }, { name: 'inventory', path: inventory }], gitWithoutPrompt);

    expect(guide?.forge).toBe('github');
    expect(guide?.results).toEqual({ host: 'github.com', path: 'team/ti-results' });
    expect(guide?.repositories[0]).toMatchObject({
      root: checkout,
      project: { host: 'github.com', path: 'team/shop' },
      reports: ['orders/reports/', 'inventory/reports/'],
      state: { exists: false, publishes: false, outdated: false, reportsMissing: ['inventory/reports/'], jobs: ['Integration tests'] },
    });
    expect(guide?.repositories[0]?.workflow).toContain('workflows: ["Integration tests"]');
  });

  it('leaves unwired a code repository that is not on GitHub', () => {
    const { orders } = shop();

    expect(ciGuideOf({ url: GITHUB_RESULTS, pages: true }, [{ name: 'orders', path: orders }], gitWithoutPrompt)?.repositories[0]?.project).toBeUndefined();
  });
});

