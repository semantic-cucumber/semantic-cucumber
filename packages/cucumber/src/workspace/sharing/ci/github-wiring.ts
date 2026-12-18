import fs from 'node:fs';
import path from 'node:path';
import { forgeOf, rawLogGlobsOf, type PipelineState } from './ci-wiring';
import type { HostedProject } from '../hub-url';
import { HUB_TOKEN_VARIABLE } from '../hub-collect';

const WORKFLOWS_FOLDER = path.join('.github', 'workflows');

/** The workflow the guide writes: a file of its own, so that no workflow of the team's is ever rewritten. */
export const RESULTS_WORKFLOW_FILE = '.github/workflows/semantic-cucumber-results.yml';

/**
 * The secret that installs the lib while it is only on GitHub's registry. GitHub refuses a secret named
 * `GITHUB_…`, the name the project's `.npmrc` reads: the workflow hands one to the other.
 */
export const PACKAGES_TOKEN_SECRET = 'SEMANTIC_CUCUMBER_PACKAGES_TOKEN';

const ARTIFACTS_FOLDER = 'semantic-cucumber-artifacts';
const WRITTEN_BY = '# Written by semantic-cucumber';

/** The GitHub repository an address names; none for another host or form. */
export function githubRepositoryOf(url: string): HostedProject | undefined {
  const found = forgeOf(url);
  return found?.forge === 'github' ? found.project : undefined;
}

export function secretsSettings(repository: HostedProject): string {
  return `https://${repository.host}/${repository.path}/settings/secrets/actions`;
}

/** The user or organization a repository belongs to: the first part of its path. */
export function ownerOf(repository: HostedProject): string {
  return repository.path.split('/')[0] ?? repository.path;
}

export function tokenCreation(repository: HostedProject): string {
  return `https://${repository.host}/settings/personal-access-tokens/new`;
}

/** What the guide's results workflow depends on, read from the code repository's files. */
export interface ResultsWorkflowInputs {
  readonly results: HostedProject;
  /** The team's workflows that keep a reports folder: the runs whose results are published. */
  readonly tests: readonly string[];
  /** The variable the `.npmrc` reads the registry's token from; none once the lib installs without one. */
  readonly packagesVariable?: string;
}

/**
 * The results workflow: once each run of the team's tests ends, red ones too, it fetches that run's
 * artifacts — no job on GitHub receives another's — and publishes them with the project's own version of the lib.
 */
export function resultsWorkflow({ results, tests, packagesVariable }: ResultsWorkflowInputs): string {
  const packages = packagesVariable === undefined ? '' : `
        env:
          ${packagesVariable}: \${{ secrets.${PACKAGES_TOKEN_SECRET} }}`;
  return `${WRITTEN_BY}: publishes the results of the workflows below to their repository once each run ends, red
# ones too. It fetches the run's artifacts: keep each suite's reports folder in them.
name: semantic-cucumber results
on:
  workflow_run:
    workflows: [${tests.map((name) => JSON.stringify(name)).join(', ')}]
    types: [completed]
permissions:
  actions: read
  contents: read
jobs:
  semantic-cucumber-results:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.workflow_run.head_sha }}
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi${packages}
      - uses: actions/download-artifact@v4
        with:
          run-id: \${{ github.event.workflow_run.id }}
          github-token: \${{ github.token }}
          path: ${ARTIFACTS_FOLDER}
      - run: npx semantic-cucumber history collect --into ${results.path} ${ARTIFACTS_FOLDER}
        env:
          ${HUB_TOKEN_VARIABLE}: \${{ secrets.${HUB_TOKEN_VARIABLE} }}
`;
}

/** The step a test job needs for its reports to reach the run's artifacts, failed runs too. */
export function reportsUpload(folder: string): string {
  return `      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: semantic-cucumber-${folder.replace(/\/+$/, '').replace(/[^A-Za-z0-9._-]+/g, '-')}
          path: |
            ${folder}
${rawLogGlobsOf(folder).map((glob) => `            !${glob}\n`).join('')}`;
}

/** A workflow of the team's: the name `workflow_run` knows it by, and its text. */
interface TeamWorkflow {
  readonly name: string;
  readonly text: string;
}

/**
 * The code repository's workflows, read again at each look as GitLab's pipeline is: the results workflow is written
 * when it is missing or no longer the one these files call for.
 */
export function githubPipelineStateOf(root: string, reports: readonly string[], results: HostedProject): PipelineState {
  const team = teamWorkflowsOf(root);
  const written = readOrEmpty(path.join(root, RESULTS_WORKFLOW_FILE));
  const expected = resultsWorkflowOf(root, reports, results);
  return {
    exists: written !== '',
    publishes: expected !== undefined && written === expected,
    outdated: written !== '' && written !== expected,
    reportsMissing: reports.filter((folder) => !team.some((workflow) => mentions(workflow.text, folder))),
    jobs: team.map((workflow) => workflow.name),
  };
}

/** Writes the results workflow whole: the file is the guide's alone. Answers whether it changed; none to write before a workflow keeps reports. */
export function writeResultsWorkflow(root: string, reports: readonly string[], results: HostedProject): { readonly file: string; readonly added: boolean } {
  const file = path.join(root, RESULTS_WORKFLOW_FILE);
  const expected = resultsWorkflowOf(root, reports, results);
  if (expected === undefined || readOrEmpty(file) === expected) return { file, added: false };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, expected);
  return { file, added: true };
}

/** The workflow as it would be written now; none while no workflow of the team's keeps a reports folder. */
export function resultsWorkflowOf(root: string, reports: readonly string[], results: HostedProject): string | undefined {
  const tests = testWorkflows(teamWorkflowsOf(root), reports);
  return tests.length === 0 ? undefined : resultsWorkflow(resultsWorkflowInputs(root, results, tests));
}

/** The variable the repository's `.npmrc` reads GitHub's registry token from, while the lib is installed from it. */
export function packagesVariableOf(root: string): string | undefined {
  const npmrc = readOrEmpty(path.join(root, '.npmrc'));
  return /^\/\/npm\.pkg\.github\.com\/:_authToken=\$\{(\w+)\}/m.exec(npmrc)?.[1];
}

function resultsWorkflowInputs(root: string, results: HostedProject, tests: readonly string[]): ResultsWorkflowInputs {
  const packagesVariable = packagesVariableOf(root);
  return { results, tests, ...(packagesVariable !== undefined ? { packagesVariable } : {}) };
}

function testWorkflows(team: readonly TeamWorkflow[], reports: readonly string[]): string[] {
  return team.filter((workflow) => reports.some((folder) => mentions(workflow.text, folder))).map((workflow) => workflow.name);
}

/** The repository's workflows, the guide's own left out, each by its `name:` — or its path, as GitHub names one without. */
function teamWorkflowsOf(root: string): TeamWorkflow[] {
  const folder = path.join(root, WORKFLOWS_FOLDER);
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((file) => /\.ya?ml$/.test(file) && `${WORKFLOWS_FOLDER.split(path.sep).join('/')}/${file}` !== RESULTS_WORKFLOW_FILE)
    .sort()
    .map((file) => {
      const text = fs.readFileSync(path.join(folder, file), 'utf8');
      const name = /^name:\s*(?:'([^']+)'|"([^"]+)"|([^#\n]+?))\s*(?:#.*)?$/m.exec(text);
      return { name: name?.[1] ?? name?.[2] ?? name?.[3] ?? `.github/workflows/${file}`, text };
    });
}

function mentions(text: string, folder: string): boolean {
  return text.includes(folder.replace(/\/+$/, ''));
}

function readOrEmpty(file: string): string {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}
