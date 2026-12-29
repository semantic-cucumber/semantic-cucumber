import { ciGuideScreenViewOf } from '../../../../src/report/pages/ci-guide/ci-guide-view';
import { translatorOf } from '../../../../src/report/shell/start/page-context';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { GuideRepository } from '../../../../src/workspace/sharing/ci/ci-guide';
import { ciGuideView } from './steps/guide-steps-html';

const translate = createTranslator(CATALOGS.en, 'en');
const results = { host: 'gitlab.com', path: 'team/ti-results' };

function repository(state: Partial<GuideRepository['state']> = {}, onGitlab = true): GuideRepository {
  return {
    root: '/work/shop',
    name: onGitlab ? 'team/shop' : 'team/lib',
    ...(onGitlab ? { project: { host: 'gitlab.com', path: 'team/shop' } } : {}),
    projects: ['orders'],
    reports: ['orders/reports/'],
    state: { exists: true, publishes: false, outdated: false, reportsMissing: [], jobs: [], ...state },
  };
}

const stepOf = (html: string, id: string): string => html.split('<li').find((step) => step.includes(`data-guide-step="${id}"`)) ?? '';

describe('the guide to feed the results repository from the CI', () => {
  it('checks from the files what they tell, and leaves the GitLab settings to tick', () => {
    const html = ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository({ publishes: true })] }, translate);

    expect(stepOf(html, 'pipeline')).toContain('guide-step done');
    expect(stepOf(html, 'allowlist')).toContain('data-guide-tick="allowlist"');
    expect(stepOf(html, 'push')).toContain('data-guide-tick="push"');
    expect(stepOf(html, 'wait')).not.toContain('guide-step done');
  });

  it('speaks of no page, in its steps nor its jobs, when the repository publishes none', () => {
    const guide = { forge: 'gitlab' as const, pages: false, results, repositories: [repository()] };
    const html = ciGuideView(guide, translate);
    const { intro, trouble } = ciGuideScreenViewOf('shop', results.path, '/', guide);

    expect(html).not.toContain('semantic-cucumber-pages');
    expect(html).not.toMatch(/rebuil[dt]/);
    expect(translatorOf(translate as never, 'en')(intro)).not.toMatch(/pages rebuilt/);
    expect(trouble?.messages).toEqual([]);
    expect(trouble?.groups.map((group) => group.repository)).not.toContain(results.path);
  });

  it('orders the steps as the pipeline runs them, each with its anchor', () => {
    const html = ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository()] }, translate);

    expect([...html.matchAll(/data-guide-step="(\w+)"/g)].map((found) => found[1])).toEqual(['pipeline', 'allowlist', 'push', 'wait']);
    expect(stepOf(html, 'push')).toContain('id="guide-push"');
  });

  it('shows the jobs it would write before writing them, and the lines the test job lacks', () => {
    const html = ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository({ reportsMissing: ['orders/reports/'] })] }, translate);

    const pipeline = stepOf(html, 'pipeline');
    expect(pipeline).toContain('semantic-cucumber-results:');
    expect(pipeline).toContain('semantic-cucumber-pages:');
    expect(pipeline).toContain('data-guide-write="/work/shop"');
    expect(pipeline).toContain('<code class="guide-file" title="/work/shop/.gitlab-ci.yml"><span class="guide-chip">shop</span>/.gitlab-ci.yml</code>');
    expect(pipeline).not.toMatch(/>[^<]*\/work\/shop\/\.gitlab-ci\.yml/);
    expect(pipeline).toMatch(/artifacts:\n    when: always\n    paths:\n      - orders\/reports\//);
  });

  it("offers to bring an earlier guide's jobs up to date, which can no longer work", () => {
    const pipeline = stepOf(ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository({ outdated: true })] }, translate), 'pipeline');

    expect(pipeline).toContain('holds the jobs of an earlier version of the guide');
    expect(pipeline).toContain('Update .gitlab-ci.yml');
    expect(pipeline).not.toContain('guide-step done');
  });

  it('names a repository off GitLab by its address at the pipeline step only, asking nothing of it', () => {
    const html = ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository({ publishes: true }), repository({}, false)] }, translate);

    expect(stepOf(html, 'pipeline')).toContain('team/lib is not on GitLab');
    expect(stepOf(html, 'pipeline')).toContain('guide-step done');
    expect(stepOf(html, 'allowlist')).not.toContain('team/lib');
  });

  it('asks the results repository to let each project in, and to accept its pushes, with the path in GitLab', () => {
    const html = ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository()] }, translate);

    expect(stepOf(html, 'allowlist')).toContain('In team/ti-results: Settings → CI/CD → Job token permissions → Add group or project → team/shop.');
    expect(stepOf(html, 'allowlist')).toContain('https://gitlab.com/team/ti-results/-/settings/ci_cd#js-token-access');
    expect(stepOf(html, 'allowlist')).toMatch(/gl-row on"><span class="gl-path">team\/shop<\/span>/);
    expect(stepOf(html, 'push')).toMatch(/gl-check on.*Allow Git push requests to the repository.*gl-check on.*Allow cross-project Git push requests/);
  });

  it("warns that the push uses the rights of whoever started the pipeline, the results repository's token in the project as the way around", () => {
    const push = stepOf(ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository()] }, translate), 'push');

    expect(push).toContain('whoever started the project&#39;s pipeline'.replace('&#39;', "'"));
    expect(push).toContain('masked variable SEMANTIC_CUCUMBER_HUB_TOKEN of team/shop');
    expect(push).toContain('https://gitlab.com/team/shop/-/settings/ci_cd#js-cicd-variables-settings');
  });

  it('never leaves a step empty when no repository of the projects is on GitLab, nor offers to tick it', () => {
    const allowlist = stepOf(ciGuideView({ forge: 'gitlab', pages: true, results, repositories: [repository({}, false)] }, translate), 'allowlist');

    expect(allowlist).toContain("None of your projects' repositories is on GitLab");
    expect(allowlist).not.toContain('data-guide-tick');
  });
});
