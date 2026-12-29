import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { CiGuide, GuideRepository } from '../../../../src/workspace/sharing/ci/ci-guide';
import { ciGuideView } from './steps/guide-steps-html';
import { stepNumber } from '../../../../src/report/pages/ci-guide/ci-guide-view';

const translate = createTranslator(CATALOGS.en, 'en');
const results = { host: 'github.com', path: 'team/ti-results' };

function repository(overrides: Partial<GuideRepository> = {}, state: Partial<GuideRepository['state']> = {}): GuideRepository {
  return {
    root: '/work/shop',
    name: 'team/shop',
    project: { host: 'github.com', path: 'team/shop' },
    projects: ['orders'],
    reports: ['orders/reports/'],
    state: { exists: false, publishes: false, outdated: false, reportsMissing: [], jobs: ['ti'], ...state },
    workflow: 'name: semantic-cucumber results\n',
    ...overrides,
  };
}

const guideOf = (...repositories: GuideRepository[]): CiGuide => ({ forge: 'github', pages: true, results, repositories });
const stepOf = (html: string, id: string): string => html.split(/<li(?=[^>]*data-guide-step=)/).find((step) => step.includes(`data-guide-step="${id}"`)) ?? '';
const listsIn = (step: string): string[][] =>
  [...step.matchAll(/<ol class="guide-settings">(.*?)<\/ol>/g)].map((list) => [...(list[1] ?? '').matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((item) => item[1] ?? ''));

describe('the guide on GitHub', () => {
  it('leads from the results workflow to the token, then to the news', () => {
    const guide = guideOf(repository());
    const html = ciGuideView(guide, translate);

    expect([...html.matchAll(/data-guide-step="(\w+)"/g)].map((found) => found[1])).toEqual(['pipeline', 'token', 'wait']);
    expect(stepNumber('token', guide)).toBe(2);
    expect(stepOf(html, 'token')).toContain('data-guide-tick="token"');
    expect(stepOf(html, 'token')).toContain('SEMANTIC_CUCUMBER_HUB_TOKEN');
    expect(stepOf(html, 'token')).toContain('href="https://github.com/team/shop/settings/secrets/actions"');
  });

  it("lists the token's settings in the order GitHub's form asks them, the results repository's owner named first", () => {
    const html = ciGuideView(guideOf(repository()), translate);

    expect(listsIn(stepOf(html, 'token'))[0]).toEqual([
      'Resource owner: team. The repository only shows in the next list once this owner is chosen.',
      'Repository access: Only select repositories, then team/ti-results.',
      'Repository permissions: Contents on Read and write. Leave the others on No access.',
    ]);
  });

  it('shows the upload each test job lacks, and offers to write the workflow', () => {
    const html = ciGuideView(guideOf(repository({ reports: ['orders/reports/', 'stock/reports/'] }, { reportsMissing: ['stock/reports/'] })), translate);

    expect(stepOf(html, 'pipeline')).toContain('path: |\n            stock/reports/\n            !stock/reports/*.log\n            !stock/reports/**/*.log');
    expect(stepOf(html, 'pipeline')).toContain('data-guide-write="/work/shop"');
    expect(stepOf(html, 'pipeline')).not.toContain('guide-step done');
  });

  it('writes no workflow before a test workflow uploads the reports', () => {
    const { workflow: _none, ...unwritable } = repository({}, { reportsMissing: ['orders/reports/'] });

    const html = ciGuideView(guideOf(unwritable), translate);

    expect(stepOf(html, 'pipeline')).not.toContain('data-guide-write');
    expect(stepOf(html, 'pipeline')).toContain('as soon as one of your workflows uploads a reports folder');
  });

  it('is done once the workflow publishes and every report is uploaded', () => {
    const html = ciGuideView(guideOf(repository({}, { exists: true, publishes: true })), translate);

    expect(stepOf(html, 'pipeline')).toContain('guide-step done');
  });

  it('names a code repository off GitHub without wiring it', () => {
    const { project: _none, ...offGithub } = repository({ name: 'team/lib' });

    expect(ciGuideView(guideOf(offGithub), translate)).toContain('team/lib is not on GitHub: the guide cannot wire it.');
  });
});
