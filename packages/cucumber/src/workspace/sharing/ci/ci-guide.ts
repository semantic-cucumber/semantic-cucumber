import path from 'node:path';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import { usableRunConfig } from '../../../configuration/project/run-config';
import { forgeOf, PIPELINE_FILE, pipelineStateOf, type CiForge, type ForgeProject, type PipelineState } from './ci-wiring';
import { hostedProjectOf, type HostedProject } from '../hub-url';
import { githubPipelineStateOf, RESULTS_WORKFLOW_FILE, resultsWorkflowOf } from './github-wiring';
import type { Git } from '../git-runner';

/** The guide's steps, by what each sets up. */
export type GuideStepId = 'pipeline' | 'allowlist' | 'push' | 'token' | 'wait';

/** A repository holding some of the owner's projects: one pipeline to wire, whatever the number of services in it. */
export interface GuideRepository {
  readonly root: string;
  /** As its address names it, `group/name`; its folder's name when it has no remote. */
  readonly name: string;
  /** Where its code lives on the results repository's forge; none elsewhere, which the guide does not wire. */
  readonly project?: HostedProject;
  readonly projects: readonly string[];
  /** Each project's reports folder, relative to the repository, as the pipeline must keep it. */
  readonly reports: readonly string[];
  readonly state: PipelineState;
  /** On GitHub, the results workflow as the guide would write it now; none while no workflow keeps the reports. */
  readonly workflow?: string;
}

/** What the guide shows, read again each time it opens: the user works on the forge meanwhile. */
export interface CiGuide {
  readonly forge: CiForge;
  readonly results: HostedProject;
  readonly repositories: readonly GuideRepository[];
  /** Whether the results repository publishes the report's pages: only then is there anything to rebuild. */
  readonly pages: boolean;
}

/** A project of the owner, where it lives on this machine. */
export interface GuidedProject {
  readonly name: string;
  readonly path: string;
}

export interface ResultsRepository {
  readonly url: string;
  readonly pages: boolean;
}

/** None when the results repository is neither on GitLab nor on GitHub. */
export function ciGuideOf({ url, pages }: ResultsRepository, projects: readonly GuidedProject[], git: Git): CiGuide | undefined {
  const forge = forgeOf(url);
  if (forge === undefined) return undefined;
  return { forge: forge.forge, results: forge.project, repositories: repositoriesOf(projects, git, forge, pages), pages };
}

export function pipelineFileOf(forge: CiForge): string {
  return forge === 'github' ? RESULTS_WORKFLOW_FILE : PIPELINE_FILE;
}

/** The projects grouped by the repository they live in: a monorepo of services has one pipeline. */
function repositoriesOf(projects: readonly GuidedProject[], git: Git, results: ForgeProject, pages: boolean): GuideRepository[] {
  const byRoot = new Map<string, GuidedProject[]>();
  for (const project of projects) {
    const answer = git(['rev-parse', '--show-toplevel'], project.path);
    if (!answer.ok) continue;
    const root = answer.stdout.trim();
    byRoot.set(root, [...(byRoot.get(root) ?? []), project]);
  }
  return [...byRoot].map(([root, members]) => {
    const origin = git(['remote', 'get-url', 'origin'], root);
    const address = origin.ok ? origin.stdout.trim() : '';
    const hosted = forgeOf(address);
    const project = hosted?.forge === results.forge ? hosted.project : undefined;
    const name = hostedProjectOf(address)?.path ?? path.basename(root);
    const reports = members.map((member) => `${toPosix(path.relative(root, ReportsLayout.ofSuite(member.path, usableRunConfig(member.path).reports).folder))}/`);
    const onGithub = results.forge === 'github';
    const state = onGithub ? githubPipelineStateOf(root, reports, results.project) : pipelineStateOf(root, reports, pages);
    const workflow = onGithub ? resultsWorkflowOf(root, reports, results.project) : undefined;
    return {
      root,
      name,
      ...(project !== undefined ? { project } : {}),
      projects: members.map((member) => member.name),
      reports,
      state,
      ...(workflow !== undefined ? { workflow } : {}),
    };
  });
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join('/');
}
