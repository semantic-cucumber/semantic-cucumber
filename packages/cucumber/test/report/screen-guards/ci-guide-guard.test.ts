import { describe, expect, it } from 'vitest';
import type { CiGuide, GuideRepository } from '../../../src/workspace/sharing/ci/ci-guide';
import { renderCiGuidePage } from '../../../src/report/pages/ci-guide/ci-guide-page';
import { openPage } from './page-reading';
import { ScreenGuard } from './screen-guard';

// The guard of the CI guide's page: its steps on GitLab and GitHub in every state, its diagram, what to
// do when the pipeline fails; the repository's panel above it has its own guard, GitLab's own words in its screens drawn.
const results = { host: 'gitlab.com', path: 'team/ti-results' };
const repository = (name: string, state: Partial<GuideRepository['state']> = {}, more: Partial<GuideRepository> = {}): GuideRepository => ({
  root: `/work/${name.split('/').pop()}`,
  name,
  project: { host: 'gitlab.com', path: name },
  projects: ['orders'],
  reports: ['orders/reports/'],
  state: { exists: true, publishes: false, outdated: false, reportsMissing: [], jobs: ['test'], ...state },
  ...more,
});
const off = (name: string): GuideRepository => {
  const { project: _project, ...rest } = repository(name);
  return rest;
};
const github = { host: 'github.com', path: 'team/ti-results' };
const guides: Record<string, CiGuide | undefined> = {
  'gitlab, nothing done': { forge: 'gitlab', pages: true, results, repositories: [repository('team/shop', { reportsMissing: ['orders/reports/'] })] },
  'gitlab, published, one outdated, one off it': {
    forge: 'gitlab', pages: true,
    results,
    repositories: [repository('team/shop', { publishes: true }), repository('team/catalog', { outdated: true }), off('team/lib')],
  },
  'gitlab, no page published': { forge: 'gitlab', pages: false, results, repositories: [repository('team/shop')] },
  'github, no page published': { forge: 'github', pages: false, results: github, repositories: [repository('team/shop', {}, { workflow: 'name: results\n' })] },
  'gitlab, none on it': { forge: 'gitlab', pages: true, results, repositories: [off('team/lib')] },
  'github': {
    forge: 'github', pages: true,
    results: github,
    repositories: [
      repository('team/shop', { reportsMissing: ['orders/reports/'] }, { workflow: 'name: results\n' }),
      repository('team/catalog', { publishes: true }, { workflow: 'name: results\n' }),
      repository('team/web', { outdated: true }, { workflow: 'name: results\n' }),
      repository('team/api'),
      off('team/lib'),
    ],
  },
  'another host': undefined,
};

describe("the guard of the CI guide's page: the page shows the view, all of it, and nothing else", () => {
  it('holds on each guide', async () => {
    const guard = new ScreenGuard({
      // The projects of the allowlist show in GitLab's screen drawn, left to it.
      notText: [/\.(id|kind|forge|tone|done|tickable|root|href|way)$/, /\.file\.(folder|file|path)$/, /\.aria$/, /\.projects\.\d+$/],
      outside: '#hub, #hubOffer, #hubLine, #hubToDo, .gl-head, .gl-body',
    });
    for (const [label, guide] of Object.entries(guides)) {
      const html = renderCiGuidePage(
        {
          hub: {
            owner: { kind: 'application', name: 'Shop' },
            name: 'Shop',
            view: { url: 'git@gitlab.com:team/ti-results.git', conflicting: false, missing: [] },
          },
          ...(guide === undefined ? {} : { guide }),
          projects: [],
          back: '/applications/Shop/',
        },
        'en',
        new Date('2026-10-30T12:00:00Z'),
      );
      const { document, close } = await openPage(html);
      // The page's view holds the guide's and the panel's, which the panel's own guard checks.
      guard.inspect(label, document.querySelector('main.desk')!, (JSON.parse(document.getElementById('ciGuideView')?.textContent ?? 'null') as { page: unknown }).page);
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
