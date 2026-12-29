import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addResultsJob, forgeOf, gitlabProjectOf, jobTokenSettings, pipelineJobsOf, pipelineStateOf, reportsArtifacts, resultsJob } from '../../../../src/workspace/sharing/ci/ci-wiring';
import { scratch } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const results = { host: 'gitlab.com', path: 'semantic-cucumber/ti-results' };

describe('the GitLab project an address names', () => {
  it('is read from SSH and HTTPS addresses, credentials and subgroups included', () => {
    expect(gitlabProjectOf('git@gitlab.com:semantic-cucumber/ti-results.git')).toEqual(results);
    expect(gitlabProjectOf('https://oauth2:secret@gitlab.example.com/team/sub/shop.git')).toEqual({ host: 'gitlab.example.com', path: 'team/sub/shop' });
    expect(gitlabProjectOf('ssh://git@gitlab.com:22/team/shop.git')).toEqual({ host: 'gitlab.com', path: 'team/shop' });
  });

  it('is none for GitHub or a path on disk, which the guide does not wire yet', () => {
    expect(gitlabProjectOf('git@github.com:team/shop.git')).toBeUndefined();
    expect(gitlabProjectOf('/srv/git/shop.git')).toBeUndefined();
  });

  it('leads to the settings where job tokens are let in', () => {
    expect(jobTokenSettings(results)).toBe('https://gitlab.com/semantic-cucumber/ti-results/-/settings/ci_cd#js-token-access');
  });
});

describe("the jobs that publish a pipeline's results", () => {
  it('publish in the last stage, after red suites too, then have the pages rebuilt once the push went through', () => {
    const jobs = resultsJob(results, true);

    expect(jobs).toMatch(/^semantic-cucumber-results:\n  stage: \.post\n  when: always\n  script:\n    - npx semantic-cucumber history collect --into semantic-cucumber\/ti-results$/m);
    expect(jobs).toMatch(/^semantic-cucumber-pages:\n  stage: \.post\n  needs: \[semantic-cucumber-results\][\s\S]*trigger:\n    project: semantic-cucumber\/ti-results$/m);
    expect(jobs).not.toContain('variables');
  });

  it('leave the pipeline green when the pages cannot be rebuilt: the results are already published', () => {
    expect(resultsJob(results, true)).toMatch(/^semantic-cucumber-pages:\n(?: {2}.*\n)*? {2}allow_failure: true$/m);
  });

  it('rebuild no page of a repository that publishes none, and gain that job once it does', () => {
    addResultsJob(root, results, false);
    const pipeline = () => fs.readFileSync(path.join(root, '.gitlab-ci.yml'), 'utf8');

    expect(pipeline()).not.toContain('trigger:');
    expect(pipelineStateOf(root, [], false).publishes).toBe(true);
    expect(pipelineStateOf(root, [], true)).toMatchObject({ publishes: false, outdated: true });
    addResultsJob(root, results, true);
    expect(pipeline()).toContain('trigger:');
    // Refused since: its trigger would find nothing to start.
    expect(pipelineStateOf(root, [], false)).toMatchObject({ publishes: false, outdated: true });
    expect(pipeline().match(/^semantic-cucumber-results:/gm)).toHaveLength(1);
  });

  it('are brought up to date when an earlier guide wrote a pages job that can turn the pipeline red', () => {
    fs.writeFileSync(path.join(root, '.gitlab-ci.yml'), resultsJob(results, true).replace('  allow_failure: true\n', ''));

    expect(pipelineStateOf(root, [], true)).toMatchObject({ publishes: false, outdated: true });
    addResultsJob(root, results, true);
    expect(pipelineStateOf(root, [], true)).toMatchObject({ publishes: true, outdated: false });
  });

  it("are added at the end of the team's pipeline, their lines untouched, and only once", () => {
    const theirs = 'stages: [test]\n\ntests:\n  script: npm test';
    fs.writeFileSync(path.join(root, '.gitlab-ci.yml'), theirs);

    const first = addResultsJob(root, results, true);
    const second = addResultsJob(root, results, true);

    const pipeline = fs.readFileSync(path.join(root, '.gitlab-ci.yml'), 'utf8');
    expect([first.added, second.added]).toEqual([true, false]);
    expect(pipeline.startsWith(`${theirs}\n\n# Written by semantic-cucumber`)).toBe(true);
    expect(pipeline.match(/^semantic-cucumber-results:/gm)).toHaveLength(1);
  });

  it("replace the trigger an earlier guide wrote, in place, the team's jobs after it kept", () => {
    const earlier = `tests:
  script: npm test

# Written by semantic-cucumber (081): hands this pipeline's results to their repository once every job ran, red
# ones too. The repository's collect job downloads this pipeline's artifacts: keep each suite's reports/ in them.
semantic-cucumber-results:
  stage: .post
  when: always
  variables:
    SEMANTIC_CUCUMBER_UPSTREAM_PIPELINE: $CI_PIPELINE_ID
  trigger:
    project: semantic-cucumber/ti-results

lint:
  script: npm run lint
`;
    fs.writeFileSync(path.join(root, '.gitlab-ci.yml'), earlier);
    expect(pipelineStateOf(root, [], true)).toMatchObject({ publishes: false, outdated: true });

    expect(addResultsJob(root, results, true).added).toBe(true);

    const pipeline = fs.readFileSync(path.join(root, '.gitlab-ci.yml'), 'utf8');
    expect(pipelineStateOf(root, [], true)).toMatchObject({ publishes: true, outdated: false });
    expect(pipeline).not.toContain('UPSTREAM');
    expect(pipeline.startsWith('tests:\n  script: npm test\n')).toBe(true);
    expect(pipeline).toMatch(/^lint:\n  script: npm run lint$/m);
    expect(pipeline.match(/# Written by semantic-cucumber/g)).toHaveLength(1);
  });
});

describe("the artifacts a suite's job keeps", () => {
  it('keeps the reports folder, failed runs too, without the logs the run wrote raw, at any depth', () => {
    expect(reportsArtifacts('orders/reports/')).toBe(
      '  artifacts:\n    when: always\n    paths:\n      - orders/reports/\n    exclude:\n      - orders/reports/*.log\n      - orders/reports/**/*.log\n',
    );
  });

  it('writes the same exclusion whether the folder ends with a slash or not', () => {
    expect(reportsArtifacts('reports')).toBe('  artifacts:\n    when: always\n    paths:\n      - reports\n    exclude:\n      - reports/*.log\n      - reports/**/*.log\n');
  });
});

describe("what a repository's files say of its pipeline", () => {
  it("tells whether it publishes to the results repository and keeps each suite's reports", () => {
    fs.writeFileSync(path.join(root, '.gitlab-ci.yml'), 'ti:\n  artifacts:\n    paths: [orders/reports/]\n');

    expect(pipelineStateOf(root, ['orders/reports/', 'inventory/reports/'], true)).toEqual({ exists: true, publishes: false, outdated: false, reportsMissing: ['inventory/reports/'], jobs: ['ti'] });

    addResultsJob(root, results, true);
    expect(pipelineStateOf(root, [], true).publishes).toBe(true);
  });

  it('knows a repository without a pipeline', () => {
    expect(pipelineStateOf(root, ['reports/'], true)).toEqual({ exists: false, publishes: false, outdated: false, reportsMissing: ['reports/'], jobs: [] });
  });

  it('names its jobs as GitLab lists them: neither its keywords nor its hidden templates', () => {
    const pipeline = `image: node:22
stages: [check, test]
default:
  before_script:
    - npm ci
steps-matched:
  script: [npm run typecheck]
.suite:
  stage: test
ti:orders:
  extends: .suite
"quoted job":
  script: [true]
`;
    expect(pipelineJobsOf(pipeline)).toEqual(['steps-matched', 'ti:orders', 'quoted job']);
  });
});

describe('the forge a repository address names', () => {
  it.each([
    ['git@gitlab.com:team/results.git', 'gitlab'],
    ['https://gitlab.mycorp.com/team/results', 'gitlab'],
    ['git@github.com:team/results.git', 'github'],
    ['https://github.mycorp.com/team/results', 'github'],
  ])('reads %s as %s, by its host', (url, forge) => {
    expect(forgeOf(url)?.forge).toBe(forge);
  });

  it.each(['git@git.mycorp.com:gitlab/results.git', 'https://git.mycorp.com/github/results', '/srv/git/results.git'])('names none for %s', (url) => {
    expect(forgeOf(url)).toBeUndefined();
  });
});

