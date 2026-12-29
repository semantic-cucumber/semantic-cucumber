import fs from 'node:fs';
import path from 'node:path';
import { hostedProjectOf, type HostedProject } from '../hub-url';

/** Where the results repository lives, which decides how a pipeline reaches it. */
export type CiForge = 'gitlab' | 'github';

/** A project on a forge the library wires, the forge read from its host: GitHub Enterprise and a GitLab of one's own count. */
export interface ForgeProject {
  readonly forge: CiForge;
  readonly project: HostedProject;
}

/** The one reading of which forge an address names, from its host alone; none for another host or a path on disk. */
export function forgeOf(url: string): ForgeProject | undefined {
  const project = hostedProjectOf(url);
  if (project === undefined) return undefined;
  if (/gitlab/i.test(project.host)) return { forge: 'gitlab', project };
  if (/github/i.test(project.host)) return { forge: 'github', project };
  return undefined;
}

/** The GitLab project an address names; none for another host or form. */
export function gitlabProjectOf(url: string): HostedProject | undefined {
  const found = forgeOf(url);
  return found?.forge === 'gitlab' ? found.project : undefined;
}

/** The settings page where a project lets other projects' job tokens in, and lets its own push. */
export function jobTokenSettings(project: HostedProject): string {
  return `https://${project.host}/${project.path}/-/settings/ci_cd#js-token-access`;
}

/** The settings page of a project's CI/CD variables. */
export function variablesSettings(project: HostedProject): string {
  return `https://${project.host}/${project.path}/-/settings/ci_cd#js-cicd-variables-settings`;
}

export const PIPELINE_FILE = '.gitlab-ci.yml';

/** The jobs' names: none a team would give one of its own. */
export const RESULTS_JOB = 'semantic-cucumber-results';
export const PAGES_JOB = 'semantic-cucumber-pages';

/** The comment that opens the jobs the guide writes: where they start, to bring them up to date. */
const WRITTEN_BY = '# Written by semantic-cucumber';

/**
 * The jobs that publish a pipeline's results, in GitLab's last stage, which every pipeline has without
 * declaring it, so the team's `stages` stay untouched. The first receives every earlier job's artifacts and pushes,
 * red suites too; the second, only where the pages are published, has the results repository rebuild them, which a job
 * token's push does not. Refused, it fails alone: the results are already published.
 */
export function resultsJob(results: HostedProject, pages: boolean): string {
  return `${WRITTEN_BY}: publishes this pipeline's results to their repository once every job ran, red ones
# too${pages ? ', then rebuilds its pages' : ''}. It receives the earlier jobs' artifacts, so keep each suite's reports/ in them.
${RESULTS_JOB}:
  stage: .post
  when: always
  script:
    - npx semantic-cucumber history collect --into ${results.path}
${pages ? pagesJob(results) : ''}`;
}

function pagesJob(results: HostedProject): string {
  return `${PAGES_JOB}:
  stage: .post
  needs: [${RESULTS_JOB}]
  allow_failure: true
  inherit:
    default: false
  trigger:
    project: ${results.path}
`;
}

/** The lines a suite's job needs for its results to reach the artifacts, the run's store with them. */
export function reportsArtifacts(reports: string): string {
  return `  artifacts:
    when: always
    paths:
      - ${reports}
    exclude:
${rawLogGlobsOf(reports).map((glob) => `      - ${glob}\n`).join('')}`;
}

// Logs are written unmasked and the results repository reads only the stores: kept as artifacts, they would show
// secrets to anyone who can download them. The folder's own logs get a glob of their own, GitLab's documentation
// promising `**` only for files in subfolders.
export function rawLogGlobsOf(reports: string): readonly string[] {
  const folder = reports.replace(/\/+$/, '');
  return [`${folder}/*.log`, `${folder}/**/*.log`];
}

/** What a repository's files say of its pipeline, read again at each look: the user edits them meanwhile. */
export interface PipelineState {
  readonly exists: boolean;
  /** It holds the publishing jobs as the guide writes them now. */
  readonly publishes: boolean;
  /** It holds them as an earlier guide wrote them, which can no longer work: to bring up to date. */
  readonly outdated: boolean;
  /** The reports folders, relative to the repository, the pipeline does not mention. */
  readonly reportsMissing: readonly string[];
  /** Its jobs, as GitLab lists them in a pipeline: what may fail. */
  readonly jobs: readonly string[];
}

/** The jobs of the results repository's pipeline, as `writeHubPipeline` names them. */
export const RESULTS_REPOSITORY_JOBS: readonly string[] = ['pages'];

// GitLab's keywords at the top of a pipeline, which are no jobs.
const PIPELINE_KEYWORDS = new Set(['default', 'include', 'stages', 'variables', 'workflow', 'image', 'services', 'cache', 'before_script', 'after_script']);

/**
 * The jobs a pipeline declares: its top-level keys, but GitLab's keywords and the hidden templates (`.suite`). Read
 * from the text, without a YAML parser: a key at the start of a line is all a job's name needs.
 */
export function pipelineJobsOf(pipeline: string): string[] {
  // A name may hold colons (`ti:orders`), never a colon and a space: that is a key and its value.
  return [...pipeline.matchAll(/^([^\s#.'"][^#]*?|'[^']+'|"[^"]+"):\s*(?:#.*)?$/gm)]
    .map((found) => (found[1] ?? '').replace(/^['"]|['"]$/g, ''))
    .filter((name) => !name.includes(': ') && !PIPELINE_KEYWORDS.has(name));
}

export function pipelineStateOf(root: string, reports: readonly string[], pages: boolean): PipelineState {
  const pipeline = readOrEmpty(path.join(root, PIPELINE_FILE));
  const holds = holdsResultsJob(pipeline);
  const works = holds && pipeline.includes('history collect --into');
  const current = works && rebuildsAsChosen(pipeline, pages);
  return {
    exists: pipeline !== '',
    publishes: current,
    outdated: holds && !current,
    reportsMissing: reports.filter((folder) => !pipeline.includes(folder)),
    jobs: pipelineJobsOf(pipeline),
  };
}

/**
 * Adds the publishing jobs at the end of the repository's pipeline, or brings the ones an earlier guide wrote up to
 * date in place — never over a job of the team's, never rewriting their lines. Answers whether the file changed.
 */
export function addResultsJob(root: string, results: HostedProject, pages: boolean): { readonly file: string; readonly added: boolean } {
  const file = path.join(root, PIPELINE_FILE);
  const pipeline = readOrEmpty(file);
  const state = pipelineStateOf(root, [], pages);
  if (state.publishes) return { file, added: false };
  if (state.outdated) {
    fs.writeFileSync(file, withJobsReplaced(pipeline, resultsJob(results, pages)));
    return { file, added: true };
  }
  const separator = pipeline === '' ? '' : pipeline.endsWith('\n') ? '\n' : '\n\n';
  fs.writeFileSync(file, `${pipeline}${separator}${resultsJob(results, pages)}`);
  return { file, added: true };
}

/** Without `allow_failure`, a pages job the results repository refuses turns the team's pipeline red. */
function rebuildsAsChosen(pipeline: string, pages: boolean): boolean {
  const job = new RegExp(`^${PAGES_JOB}:.*\\n(?:(?:[ \\t#].*)?\\n)*`, 'm').exec(`${pipeline}\n`)?.[0];
  return pages ? job !== undefined && /^\s+allow_failure: true/m.test(job) : job === undefined;
}

function holdsResultsJob(pipeline: string): boolean {
  return new RegExp(`^${RESULTS_JOB}:`, 'm').test(pipeline);
}

/** The guide's earlier jobs, from their comment to the next job of the team's, replaced by today's. */
function withJobsReplaced(pipeline: string, jobs: string): string {
  const lines = pipeline.split('\n');
  const job = lines.findIndex((line) => line.startsWith(`${RESULTS_JOB}:`));
  let start = job;
  while (start > 0 && (lines[start - 1] ?? '').startsWith('#')) start -= 1;
  const ours = (line: string): boolean => line.startsWith(`${RESULTS_JOB}:`) || line.startsWith(`${PAGES_JOB}:`);
  let end = job + 1;
  while (end < lines.length && (!/^[^\s#]/.test(lines[end] ?? '') || ours(lines[end] ?? ''))) end += 1;
  const after = lines.slice(end).join('\n');
  return `${lines.slice(0, start).join('\n')}\n${jobs}${after === '' ? '' : `\n${after}`}`;
}

function readOrEmpty(file: string): string {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}
