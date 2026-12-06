import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCollect, type CollectDependencies } from '../../../../src/entry-points/cli/commands/collect-command';
import { gitWithoutPrompt, type Git } from '../../../../src/workspace/sharing/git-runner';
import { publishToHub } from '../../../../src/workspace/sharing/publication/hub-publication';
import { bareRepository, cloned, scratch, storeWith } from '../../../workspace/sharing/hub-fixtures';

const translate = createTranslator(CATALOGS.en, 'en');
let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const shop = { kind: 'application' as const, name: 'shop' };
const gitlab = { CI_SERVER_URL: 'https://gitlab.com', CI_JOB_TOKEN: 'job' };
const ADDRESS = 'https://gitlab-ci-token:job@gitlab.com/team/ti-results.git';

/** git as the job runs it, GitLab's address leading to a repository on disk. */
function routedTo(repository: string): Git {
  return (args, cwd) => gitWithoutPrompt(args.map((arg) => (arg === ADDRESS ? repository : arg)), cwd);
}

/** The results repository, published once from a machine, and the project's job folder, its artifacts laid out. */
function placed(): { repository: string; job: string } {
  const repository = bareRepository(root, 'ti-results.git');
  publishToHub({ url: repository, descriptor: shop, projects: ['orders'], store: storeWith(root, 'orders', ['o1'], 'shop') }, gitWithoutPrompt);
  const job = path.join(root, 'job');
  fs.cpSync(storeWith(root, 'inventory', ['i1'], 'shop').root, path.join(job, 'inventory', 'reports', 'store'), { recursive: true });
  return { repository, job };
}

function collected(args: string[], overrides: Partial<CollectDependencies>) {
  const out: string[] = [];
  const err: string[] = [];
  const dependencies: CollectDependencies = { translate, env: gitlab, cwd: root, git: gitWithoutPrompt, ...overrides };
  const code = runCollect(args, { out: (line) => out.push(line), err: (line) => err.push(line) }, dependencies);
  return { code, out, err };
}

describe('semantic-cucumber history collect --into, in the last job of the project', () => {
  it("publishes the stores the earlier jobs left as artifacts in the job's folder", () => {
    const { repository, job } = placed();

    const { code, out } = collected(['--into', 'team/ti-results'], { cwd: job, git: routedTo(repository) });

    expect(code).toBe(0);
    expect(out.at(-1)).toContain('Published: 1 project');
    expect(out.at(-1)).not.toContain('job@');
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'inventory', 'project.json'))).toBe(true);
  });

  it('fails when the artifacts hold no result, for the team to see the reports are not kept', () => {
    const { repository } = placed();
    const empty = path.join(root, 'empty');
    fs.mkdirSync(empty);

    const { code, err } = collected(['--into', 'team/ti-results'], { cwd: empty, git: routedTo(repository) });

    expect(code).toBe(1);
    expect(err[0]).toBe('No result of shop to collect.');
  });

  it('says the results repository refused the clone, its address without the token', () => {
    const { code, err } = collected(['--into', 'team/ti-results'], { git: () => ({ ok: false, stdout: '', stderr: 'remote: HTTP Basic: Access denied' }) });

    expect(code).toBe(1);
    expect(err[0]).toBe('The results repository refused the clone of https://gitlab.com/team/ti-results.git: remote: HTTP Basic: Access denied');
  });

  it('refuses a repository that never received a publication', () => {
    const empty = bareRepository(root, 'empty.git');
    const { job } = placed();

    const { code, err } = collected(['--into', 'team/ti-results'], { cwd: job, git: routedTo(empty) });

    expect(code).toBe(1);
    expect(err[0]).toContain('no hub.json');
  });

  it('needs the repository to publish into, and runs in a CI only', () => {
    expect(collected([], {}).err[0]).toContain('history collect --into');
    expect(collected(['--into', 'team/ti-results'], { env: {} }).err[0]).toContain('CI_SERVER_URL');
  });
});

describe('semantic-cucumber history collect --into, in a GitHub workflow', () => {
  const github = { GITHUB_ACTIONS: 'true', GITHUB_SERVER_URL: 'https://github.com' };
  const GITHUB_ADDRESS = 'https://x-access-token:secret@github.com/team/ti-results.git';

  it('publishes with the token the team set for the results repository', () => {
    const { repository, job } = placed();
    const git: Git = (args, cwd) => gitWithoutPrompt(args.map((arg) => (arg === GITHUB_ADDRESS ? repository : arg)), cwd);

    const { code } = collected(['--into', 'team/ti-results'], { env: { ...github, SEMANTIC_CUCUMBER_HUB_TOKEN: 'secret' }, cwd: job, git });

    expect(code).toBe(0);
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'inventory'))).toBe(true);
  });

  it('names the secret to set when the workflow has none', () => {
    const { code, err } = collected(['--into', 'team/ti-results'], { env: github });

    expect(code).toBe(1);
    expect(err[0]).toContain('SEMANTIC_CUCUMBER_HUB_TOKEN');
    expect(err[0]).not.toContain('CI_SERVER_URL');
  });
});
