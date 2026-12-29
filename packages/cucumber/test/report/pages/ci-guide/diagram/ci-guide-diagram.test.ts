import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { GuideRepository } from '../../../../../src/workspace/sharing/ci/ci-guide';
import { ciGuideDiagram as diagramMarkup } from '../../../../../src/report/pages/ci-guide/diagram/ci-guide-diagram';

const translate = createTranslator(CATALOGS.en, 'en');
/** The diagram as written, its empty drawing elements read closed on themselves, as an SVG spells them. */
const ciGuideDiagram = (...diagram: Parameters<typeof diagramMarkup>): string => diagramMarkup(...diagram).replace(/><\/(line|circle|rect|path)>/g, '/>');
const results = { host: 'gitlab.com', path: 'team/ti-results' };

function repository(name: string, onForge = true, host = 'gitlab.com'): GuideRepository {
  return {
    root: `/work/${name}`,
    name,
    ...(onForge ? { project: { host, path: name } } : {}),
    projects: ['orders'],
    reports: ['orders/reports/'],
    state: { exists: true, publishes: false, outdated: false, reportsMissing: [], jobs: [] },
  };
}

const badges = (svg: string): string[] => [...svg.matchAll(/data-guide-badge="(\w+)"><circle[^>]*\/><text[^>]*>(\d)</g)].map((found) => `${found[2]}:${found[1]}`);

describe("the diagram of the results' way", () => {
  it('draws the code repository and the results repository by their names, each step where it acts, numbered as in the guide', () => {
    const svg = ciGuideDiagram({ forge: 'gitlab', pages: true, results, repositories: [repository('team/shop')] }, translate);

    expect(svg).toContain('>team/shop</text>');
    expect(svg).toContain('>team/ti-results</text>');
    expect(new Set(badges(svg))).toEqual(new Set(['1:pipeline', '2:allowlist', '3:push', '4:wait']));
    expect(svg).toContain('href="#guide-allowlist"');
  });

  it("draws the project's two jobs reaching the results repository: the push, then the pages' rebuild", () => {
    const svg = ciGuideDiagram({ forge: 'gitlab', pages: true, results, repositories: [repository('team/shop')] }, translate);

    expect(svg).toContain('>Job semantic-cucumber-results</text>');
    expect(svg).toContain('>Job semantic-cucumber-pages</text>');
    expect(svg).toMatch(/<line class="gd-arrow"[^>]*\/><text class="gd-arrow-label"[^>]*>git push</);
    expect(svg).toMatch(/<line class="gd-arrow"[^>]*\/><text class="gd-arrow-label"[^>]*>triggers</);
  });

  it('draws a box for each code repository on GitLab, and nothing when none is', () => {
    const two = ciGuideDiagram({ forge: 'gitlab', pages: true, results, repositories: [repository('team/shop'), repository('team/api'), repository('team/lib', false)] }, translate);

    expect(two.match(/class="gd-project"/g)).toHaveLength(2);
    expect(two).not.toContain('team/lib');
    expect(ciGuideDiagram({ forge: 'gitlab', pages: true, results, repositories: [repository('team/lib', false)] }, translate)).toBe('');
  });
});

describe("the diagram of the results' way on GitHub", () => {
  const githubResults = { host: 'github.com', path: 'team/ti-results' };
  const onGithub = (name: string): GuideRepository => repository(name, true, 'github.com');

  it('numbers each step where it acts, as the guide does', () => {
    const svg = ciGuideDiagram({ forge: 'github', pages: true, results: githubResults, repositories: [onGithub('team/shop')] }, translate);

    expect(svg).toContain('>team/shop</text>');
    expect(svg).toContain('>team/ti-results</text>');
    expect(new Set(badges(svg))).toEqual(new Set(['1:pipeline', '2:token', '3:wait']));
  });

  it('draws the results workflow started by the tests, pushing with its secret token into the results repository, whose push puts the pages online', () => {
    const svg = ciGuideDiagram({ forge: 'github', pages: true, results: githubResults, repositories: [onGithub('team/shop')] }, translate);

    expect(svg).toContain('>Test workflows</text>');
    expect(svg).toContain('>reports/ uploaded as an artifact</text>');
    expect(svg).toContain('>Workflow semantic-cucumber-results</text>');
    expect(svg).toMatch(/>secret <tspan[^>]*>SEMANTIC_CUCUMBER_HUB_TOKEN<\/tspan><\/text>/);
    expect(svg).toContain('>Workflow pages: the pages online</text>');
    expect(svg.match(/class="gd-arrow"/g)).toHaveLength(1);
    expect(svg).toMatch(/<line class="gd-arrow"[^>]*\/><text class="gd-arrow-label"[^>]*>git push</);
  });

  it('draws nothing when no code repository is on GitHub', () => {
    expect(ciGuideDiagram({ forge: 'github', pages: true, results: githubResults, repositories: [repository('team/lib', false)] }, translate)).toBe('');
  });
});
