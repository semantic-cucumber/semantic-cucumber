import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  githubPipelineStateOf,
  githubRepositoryOf,
  packagesVariableOf,
  reportsUpload,
  RESULTS_WORKFLOW_FILE,
  resultsWorkflow,
  writeResultsWorkflow,
} from '../../../../src/workspace/sharing/ci/github-wiring';
import { scratch } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const results = { host: 'github.com', path: 'team/ti-results' };

function workflow(file: string, text: string): void {
  const folder = path.join(root, '.github', 'workflows');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, file), text);
}

const TESTS = 'name: Integration tests\njobs:\n  ti:\n    steps:\n      - uses: actions/upload-artifact@v4\n        with:\n          path: orders/reports/\n';

describe('a repository on GitHub', () => {
  it('is named by its SSH or HTTPS address, on github.com or a GitHub Enterprise host', () => {
    expect(githubRepositoryOf('git@github.com:team/ti-results.git')).toEqual(results);
    expect(githubRepositoryOf('https://github.example.com/team/ti-results')).toEqual({ host: 'github.example.com', path: 'team/ti-results' });
    expect(githubRepositoryOf('git@gitlab.com:team/ti-results.git')).toBeUndefined();
  });
});

describe('the results workflow', () => {
  it('starts at the end of the test workflows, red runs too, and publishes their artifacts with the token set for the results repository', () => {
    const text = resultsWorkflow({ results, tests: ['Integration tests'] });

    expect(text).toContain('workflow_run:\n    workflows: ["Integration tests"]\n    types: [completed]');
    expect(text).not.toContain('conclusion');
    expect(text).toContain('run-id: ${{ github.event.workflow_run.id }}');
    expect(text).toContain('ref: ${{ github.event.workflow_run.head_sha }}');
    expect(text).toContain('npx semantic-cucumber history collect --into team/ti-results semantic-cucumber-artifacts');
    expect(text).toContain('SEMANTIC_CUCUMBER_HUB_TOKEN: ${{ secrets.SEMANTIC_CUCUMBER_HUB_TOKEN }}');
  });

  it("hands the packages token to the variable the .npmrc reads, only while it reads one", () => {
    expect(resultsWorkflow({ results, tests: ['ti'], packagesVariable: 'GITHUB_PACKAGES_TOKEN' })).toContain('GITHUB_PACKAGES_TOKEN: ${{ secrets.SEMANTIC_CUCUMBER_PACKAGES_TOKEN }}');
    expect(resultsWorkflow({ results, tests: ['ti'] })).not.toContain('PACKAGES');
  });

  it('reads the variable from the line of the .npmrc that authenticates on GitHub’s registry', () => {
    fs.writeFileSync(path.join(root, '.npmrc'), '@semantic-cucumber:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}\n');

    expect(packagesVariableOf(root)).toBe('GITHUB_PACKAGES_TOKEN');
    fs.writeFileSync(path.join(root, '.npmrc'), 'save-exact=true\n');
    expect(packagesVariableOf(root)).toBeUndefined();
  });

  it('uploads a reports folder under a name of its own, failed runs too, without the logs the run wrote raw', () => {
    expect(reportsUpload('orders/reports/')).toBe(
      '      - uses: actions/upload-artifact@v4\n        if: always()\n        with:\n          name: semantic-cucumber-orders-reports\n          path: |\n            orders/reports/\n            !orders/reports/*.log\n            !orders/reports/**/*.log\n',
    );
  });
});

describe("the code repository's workflows, as the guide reads them", () => {
  it('names the test workflows by their name, or their path when they have none', () => {
    workflow('ti.yml', TESTS);
    workflow('lint.yml', 'on: push\njobs:\n  lint:\n    steps: []\n');

    expect(githubPipelineStateOf(root, ['orders/reports/'], results).jobs).toEqual(['.github/workflows/lint.yml', 'Integration tests']);
  });

  it('tells the reports no workflow uploads, and writes nothing before one does', () => {
    workflow('lint.yml', 'name: lint\n');

    expect(githubPipelineStateOf(root, ['orders/reports/'], results)).toMatchObject({ exists: false, publishes: false, reportsMissing: ['orders/reports/'] });
    expect(writeResultsWorkflow(root, ['orders/reports/'], results).added).toBe(false);
    expect(fs.existsSync(path.join(root, RESULTS_WORKFLOW_FILE))).toBe(false);
  });

  it('writes the results workflow for the workflows that upload reports, then holds it as publishing', () => {
    workflow('ti.yml', TESTS);
    workflow('lint.yml', 'name: lint\n');

    expect(writeResultsWorkflow(root, ['orders/reports/'], results).added).toBe(true);
    expect(fs.readFileSync(path.join(root, RESULTS_WORKFLOW_FILE), 'utf8')).toContain('workflows: ["Integration tests"]');
    expect(githubPipelineStateOf(root, ['orders/reports/'], results)).toMatchObject({ exists: true, publishes: true, outdated: false, reportsMissing: [] });
    expect(writeResultsWorkflow(root, ['orders/reports/'], results).added).toBe(false);
  });

  it('holds the workflow outdated once a test workflow is renamed, and writes it again whole', () => {
    workflow('ti.yml', TESTS);
    writeResultsWorkflow(root, ['orders/reports/'], results);
    workflow('ti.yml', TESTS.replace('Integration tests', 'TI'));

    expect(githubPipelineStateOf(root, ['orders/reports/'], results)).toMatchObject({ publishes: false, outdated: true });
    expect(writeResultsWorkflow(root, ['orders/reports/'], results).added).toBe(true);
    expect(fs.readFileSync(path.join(root, RESULTS_WORKFLOW_FILE), 'utf8')).toContain('workflows: ["TI"]');
  });
});
