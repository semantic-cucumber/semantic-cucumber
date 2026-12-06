import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeHubPipeline } from '../../../../src/workspace/sharing/ci/pages-pipeline';
import { scratch } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the job that serves the pages of a repository', () => {
  it('is the GitLab pipeline or the GitHub workflow, as the URL names the host, publishing public/', () => {
    const gitlab = path.join(root, 'gitlab');
    const github = path.join(root, 'github');

    writeHubPipeline(gitlab, 'git@gitlab.com:team/shop-semantic.git');
    writeHubPipeline(github, 'git@github.com:team/shop-semantic.git');

    expect(fs.readFileSync(path.join(gitlab, '.gitlab-ci.yml'), 'utf8')).toMatch(/pages:[\s\S]*paths:\s*\n\s*- public/);
    expect(fs.readFileSync(path.join(github, '.github', 'workflows', 'semantic-cucumber-pages.yml'), 'utf8')).toMatch(/upload-pages-artifact[\s\S]*path: public/);
  });

  it("is not written for another host, nor over the team's own", () => {
    const own = path.join(root, 'own');
    fs.mkdirSync(own);
    fs.writeFileSync(path.join(own, '.gitlab-ci.yml'), 'theirs\n');

    writeHubPipeline(own, 'git@gitlab.example.com:team/x.git');
    writeHubPipeline(path.join(root, 'elsewhere'), '/srv/git/x.git');

    expect(fs.readFileSync(path.join(own, '.gitlab-ci.yml'), 'utf8')).toBe('theirs\n');
    expect(fs.existsSync(path.join(root, 'elsewhere'))).toBe(false);
  });
});

describe("the pipeline the library wrote, brought back to its pages", () => {
  it('loses the collect job an earlier version wrote: it would run on each trigger, and fail', () => {
    const gitlab = path.join(root, 'gitlab');
    fs.mkdirSync(gitlab);
    fs.writeFileSync(path.join(gitlab, '.gitlab-ci.yml'), '# Written by semantic-cucumber: pages\npages:\n  script: [true]\n\n# Written by semantic-cucumber (081): collects\ncollect:\n  script: [semantic-cucumber history collect]\n');

    writeHubPipeline(gitlab, 'git@gitlab.com:team/ti-results.git');

    const pipeline = fs.readFileSync(path.join(gitlab, '.gitlab-ci.yml'), 'utf8');
    expect(pipeline).toMatch(/^pages:/m);
    expect(pipeline).not.toMatch(/^collect:/m);
  });

  it('is the GitHub workflow on GitHub Enterprise too, as the CI guide takes it', () => {
    const enterprise = path.join(root, 'enterprise');

    writeHubPipeline(enterprise, 'https://github.mycorp.com/team/shop-semantic');

    expect(fs.existsSync(path.join(enterprise, '.github', 'workflows', 'semantic-cucumber-pages.yml'))).toBe(true);
  });

  it('is decided by the host, not by a word the path of the repository holds', () => {
    const unknownHost = path.join(root, 'unknown-host');

    writeHubPipeline(unknownHost, 'git@git.mycorp.com:gitlab/shop-semantic.git');

    expect(fs.existsSync(unknownHost)).toBe(false);
  });
});

