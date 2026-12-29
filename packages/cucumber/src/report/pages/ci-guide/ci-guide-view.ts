import path from 'node:path';
import type { MessageKey } from '../../../i18n/catalogs';
import type { CiGuide, GuideRepository, GuideStepId } from '../../../workspace/sharing/ci/ci-guide';
import { pipelineFileOf } from '../../../workspace/sharing/ci/ci-guide';
import { TRIGGER_FAILURES } from '../../../workspace/sharing/ci/ci-log-diagnosis';
import {
  jobTokenSettings,
  PAGES_JOB,
  PIPELINE_FILE,
  reportsArtifacts,
  RESULTS_JOB,
  RESULTS_REPOSITORY_JOBS,
  resultsJob,
  variablesSettings,
} from '../../../workspace/sharing/ci/ci-wiring';
import { ownerOf, reportsUpload, RESULTS_WORKFLOW_FILE, secretsSettings, tokenCreation } from '../../../workspace/sharing/ci/github-wiring';
import { HUB_TOKEN_VARIABLE } from '../../../workspace/sharing/hub-collect';
import { catalogText, type CatalogText } from '../../../support/view-text';

/** A repository's pipeline file as the guide shows it: its folder in a chip, the file's full path for the tooltip. */
export interface GuideFile {
  readonly folder: string;
  readonly file: string;
  readonly path: string;
}

/** A link to a page of the forge, opened beside the guide. */
export interface GuideLink {
  readonly href: string;
  readonly label: CatalogText;
}

/** What a step shows, in order: sentences, code to copy, a button that writes a file, links, the forge's screens drawn. */
export type GuidePart =
  /** A sentence, its file in a chip where it names one; a link written after it, as the guide always wrote it. */
  | {
      readonly kind: 'say';
      readonly tone: '' | 'hub-warn' | 'guide-ok' | 'guide-note';
      readonly text: CatalogText;
      readonly file?: GuideFile;
      readonly then?: GuideLink;
    }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'write'; readonly root: string; readonly label: CatalogText }
  | { readonly kind: 'link'; readonly link: GuideLink }
  /** The settings of a form of the forge, in the order the form asks them. */
  | { readonly kind: 'settings'; readonly items: readonly CatalogText[] }
  | { readonly kind: 'allowlist'; readonly projects: readonly string[]; readonly aria: CatalogText }
  | { readonly kind: 'push'; readonly aria: CatalogText }
  | { readonly kind: 'wait' };

/** One step: why it is needed, what to do; done when the files tell it, tickable when only the forge knows. */
export interface GuideStepView {
  readonly id: GuideStepId;
  readonly title: CatalogText;
  readonly why: CatalogText;
  readonly parts: readonly GuidePart[];
  readonly done: boolean;
  readonly tickable: boolean;
}

/** In the order the pipeline runs them, which the diagram draws. */
const GITLAB_GUIDE_STEPS: readonly GuideStepId[] = ['pipeline', 'allowlist', 'push', 'wait'];

const GITHUB_GUIDE_STEPS: readonly GuideStepId[] = ['pipeline', 'token', 'wait'];

/** The guide's steps, in the order the pipeline runs them. */
function guideSteps(guide: CiGuide): readonly GuideStepId[] {
  return guide.forge === 'github' ? GITHUB_GUIDE_STEPS : GITLAB_GUIDE_STEPS;
}

/** The step's number, as the guide and its diagram show it. */
export function stepNumber(id: GuideStepId, guide: CiGuide): number {
  return guideSteps(guide).indexOf(id) + 1;
}

/**
 * The guide's steps, each saying what to do, where, and whether it is done. What the files tell
 * is checked; what only the forge's settings tell is ticked by the user. The code it would write is shown before.
 */
export function guideStepsViewOf(guide: CiGuide): GuideStepView[] {
  return guideSteps(guide).map((id) => (guide.forge === 'github' ? githubStepOf(id, guide) : gitlabStepOf(id, guide)));
}

function step(id: GuideStepId, title: MessageKey, why: CatalogText, parts: readonly GuidePart[], done: boolean | 'tick'): GuideStepView {
  return { id, title: catalogText(title), why, parts, done: done === true, tickable: done === 'tick' };
}

function say(
  text: CatalogText,
  tone: '' | 'hub-warn' | 'guide-ok' | 'guide-note' = '',
  more: Partial<Pick<Extract<GuidePart, { kind: 'say' }>, 'file' | 'then'>> = {},
): GuidePart {
  return { kind: 'say', tone, text, ...more };
}

function link(href: string, label: MessageKey): GuidePart {
  return { kind: 'link', link: { href, label: catalogText(label) } };
}

function fileOf(repository: GuideRepository, forge: CiGuide['forge']): GuideFile {
  const file = pipelineFileOf(forge);
  return { folder: path.basename(repository.root), file, path: path.join(repository.root, file) };
}

/** A sentence that names the repository's pipeline file, as the chip shows it. */
function withFile(key: MessageKey, repository: GuideRepository, forge: CiGuide['forge'], tone: '' | 'hub-warn' | 'guide-ok'): GuidePart {
  const file = fileOf(repository, forge);
  return say(catalogText(key, { file: `${file.folder}/${file.file}` }), tone, { file });
}

function waitStep(why: CatalogText): GuideStepView {
  return step('wait', 'hub.guide.wait.title', why, [{ kind: 'wait' }], false);
}

/** What a step asking something of each project repository says when none is on the forge: never an empty step. */
const NONE_WIREABLE: GuidePart = say(catalogText('hub.guide.none'), 'hub-warn');

function gitlabStepOf(id: GuideStepId, guide: CiGuide): GuideStepView {
  const results = guide.results.path;
  if (id === 'allowlist') {
    const wired = wireable(guide);
    const why = catalogText('hub.guide.allowlist.why', { results });
    if (wired.length === 0) return step('allowlist', 'hub.guide.allowlist.title', why, [NONE_WIREABLE], false);
    return step(
      'allowlist',
      'hub.guide.allowlist.title',
      why,
      [
        ...wired.map((repository) => say(catalogText('hub.guide.allowlist.how', { results, repository: repository.name }))),
        link(jobTokenSettings(guide.results), 'hub.guide.allowlist.link'),
        { kind: 'allowlist', projects: wired.map((repository) => repository.name), aria: catalogText('hub.guide.allowlist.mock') },
      ],
      'tick',
    );
  }
  if (id === 'push') {
    const otherwise = wireable(guide).map((repository) =>
      say(catalogText('hub.guide.push.otherwise', { results, variable: HUB_TOKEN_VARIABLE, repository: repository.name }), 'guide-note', {
        ...(repository.project === undefined ? {} : { then: { href: variablesSettings(repository.project), label: catalogText('hub.guide.variables') } }),
      }),
    );
    return step(
      'push',
      'hub.guide.push.title',
      catalogText('hub.guide.push.why', { results }),
      [
        say(catalogText('hub.guide.push.how', { results })),
        link(jobTokenSettings(guide.results), 'hub.guide.allowlist.link'),
        { kind: 'push', aria: catalogText('hub.guide.push.mock') },
        say(catalogText(guide.pages ? 'hub.guide.push.user' : 'hub.guide.push.userAlone', { results }), 'guide-note'),
        ...otherwise,
      ],
      'tick',
    );
  }
  if (id === 'wait') return waitStep(catalogText(guide.pages ? 'hub.guide.wait.say' : 'hub.guide.wait.sayAlone', { results }));
  const wired = wireable(guide);
  const done = wired.length > 0 && wired.every((repository) => repository.state.publishes && repository.state.reportsMissing.length === 0);
  return step(
    'pipeline',
    'hub.guide.pipeline.title',
    catalogText(guide.pages ? 'hub.guide.pipeline.why' : 'hub.guide.pipeline.whyAlone', { results }),
    guide.repositories.flatMap((repository) => gitlabPipelineOf(repository, guide)),
    done,
  );
}

function gitlabPipelineOf(repository: GuideRepository, guide: CiGuide): GuidePart[] {
  if (repository.project === undefined) return [say(catalogText('hub.guide.pipeline.offGitlab', { repository: repository.name }), 'hub-warn')];
  const write = (said: GuidePart, button: MessageKey): GuidePart[] => [
    said,
    { kind: 'code', text: resultsJob(guide.results, guide.pages) },
    { kind: 'write', root: repository.root, label: catalogText(button, { file: PIPELINE_FILE }) },
  ];
  const trigger = repository.state.publishes
    ? [withFile('hub.guide.pipeline.publishes', repository, guide.forge, 'guide-ok')]
    : repository.state.outdated
      ? write(withFile('hub.guide.pipeline.outdated', repository, guide.forge, 'hub-warn'), 'hub.guide.pipeline.update')
      : write(withFile(guide.pages ? 'hub.guide.pipeline.add' : 'hub.guide.pipeline.addAlone', repository, guide.forge, ''), 'hub.guide.pipeline.write');
  const artifacts = repository.state.reportsMissing.flatMap((folder): GuidePart[] => [
    say(catalogText('hub.guide.pipeline.artifacts', { folder })),
    { kind: 'code', text: reportsArtifacts(folder) },
  ]);
  return [...trigger, ...artifacts];
}

/** The guide on GitHub: the results workflow, the token it pushes with, then the news. */
function githubStepOf(id: GuideStepId, guide: CiGuide): GuideStepView {
  const results = guide.results.path;
  const secretLink = (repository: GuideRepository): GuidePart[] =>
    repository.project === undefined ? [] : [link(secretsSettings(repository.project), 'hub.guide.github.secrets')];
  if (id === 'token') {
    const secrets = wireable(guide).flatMap((repository) => [
      say(catalogText('hub.guide.github.token.secret', { variable: HUB_TOKEN_VARIABLE, repository: repository.name })),
      ...secretLink(repository),
    ]);
    return step(
      'token',
      'hub.guide.github.token.title',
      catalogText('hub.guide.github.token.why', { results }),
      [
        say(catalogText('hub.guide.github.token.how')),
        {
          kind: 'settings',
          items: [
            catalogText('hub.guide.github.token.owner', { owner: ownerOf(guide.results) }),
            catalogText('hub.guide.github.token.access', { results }),
            catalogText('hub.guide.github.token.permission'),
          ],
        },
        link(tokenCreation(guide.results), 'hub.guide.github.token.link'),
        ...secrets,
        say(catalogText('hub.guide.github.token.approval', { results }), 'guide-note'),
      ],
      'tick',
    );
  }
  if (id === 'wait') return waitStep(catalogText(guide.pages ? 'hub.guide.github.wait.say' : 'hub.guide.github.wait.sayAlone', { results, file: RESULTS_WORKFLOW_FILE }));
  const wired = wireable(guide);
  const done = wired.length > 0 && wired.every((repository) => repository.state.publishes && repository.state.reportsMissing.length === 0);
  return step(
    'pipeline',
    'hub.guide.github.pipeline.title',
    catalogText('hub.guide.github.pipeline.why', { results }),
    guide.repositories.flatMap(githubWorkflowOf),
    done,
  );
}

/** First the reports each test job must upload, then the results workflow that fetches them. */
function githubWorkflowOf(repository: GuideRepository): GuidePart[] {
  if (repository.project === undefined) return [say(catalogText('hub.guide.github.offGithub', { repository: repository.name }), 'hub-warn')];
  const uploads = repository.state.reportsMissing.flatMap((folder): GuidePart[] => [
    say(catalogText('hub.guide.github.pipeline.upload', { folder })),
    { kind: 'code', text: reportsUpload(folder) },
  ]);
  const write = (said: GuidePart, button: MessageKey): GuidePart[] => [
    said,
    { kind: 'code', text: repository.workflow ?? '' },
    { kind: 'write', root: repository.root, label: catalogText(button, { file: RESULTS_WORKFLOW_FILE }) },
  ];
  const workflow =
    repository.workflow === undefined
      ? [say(catalogText('hub.guide.github.pipeline.uploadFirst'), 'guide-note')]
      : repository.state.publishes
        ? [withFile('hub.guide.pipeline.publishes', repository, 'github', 'guide-ok')]
        : repository.state.outdated
          ? write(withFile('hub.guide.github.pipeline.outdated', repository, 'github', 'hub-warn'), 'hub.guide.pipeline.update')
          : write(withFile('hub.guide.github.pipeline.add', repository, 'github', ''), 'hub.guide.github.pipeline.write');
  return [...uploads, ...workflow];
}

/** The repositories the guide can wire: on the forge. The others are only named, at the pipeline step. */
function wireable(guide: CiGuide): GuideRepository[] {
  return guide.repositories.filter((repository) => repository.project !== undefined);
}

/** The way the results go on GitLab: each code repository on the forge, the results repository. */
export interface GitlabDiagramView {
  readonly forge: 'gitlab';
  readonly projects: readonly string[];
  readonly results: string;
  readonly pages: boolean;
  readonly numbers: Readonly<Record<'pipeline' | 'allowlist' | 'push' | 'wait', number>>;
}

/** The way the results go on GitHub, with the secrets each code repository holds. */
export interface GithubDiagramView {
  readonly forge: 'github';
  readonly projects: readonly string[];
  readonly results: string;
  readonly pages: boolean;
  readonly numbers: Readonly<Record<'pipeline' | 'token' | 'wait', number>>;
  readonly hubSecret: string;
}

export type GuideDiagramView = GitlabDiagramView | GithubDiagramView;

export function guideDiagramViewOf(guide: CiGuide): GuideDiagramView | null {
  const projects = wireable(guide).map((repository) => repository.name);
  if (projects.length === 0) return null;
  return guide.forge === 'github' ? githubDiagramViewOf(guide, projects) : gitlabDiagramViewOf(guide, projects);
}

function gitlabDiagramViewOf(guide: CiGuide, projects: readonly string[]): GitlabDiagramView {
  return {
    forge: 'gitlab',
    projects,
    results: guide.results.path,
    pages: guide.pages,
    numbers: {
      pipeline: stepNumber('pipeline', guide),
      allowlist: stepNumber('allowlist', guide),
      push: stepNumber('push', guide),
      wait: stepNumber('wait', guide),
    },
  };
}

function githubDiagramViewOf(guide: CiGuide, projects: readonly string[]): GithubDiagramView {
  return {
    forge: 'github',
    projects,
    results: guide.results.path,
    pages: guide.pages,
    numbers: { pipeline: stepNumber('pipeline', guide), token: stepNumber('token', guide), wait: stepNumber('wait', guide) },
    hubSecret: HUB_TOKEN_VARIABLE,
  };
}

/** A job that may fail, as GitLab names it, and the way the guide asks about it: no log for the trigger, a log otherwise. */
export interface TroubleJob {
  readonly name: string;
  readonly way: 'trigger' | 'other';
}

/** After the last step, GitLab's only: what to do when the pipeline fails. */
export interface GuideTroubleView {
  readonly groups: readonly { readonly repository: string; readonly jobs: readonly TroubleJob[] }[];
  readonly messages: readonly string[];
}

function guideTroubleViewOf(guide: CiGuide): GuideTroubleView | null {
  if (guide.forge !== 'gitlab') return null;
  const jobs = (names: readonly string[]): TroubleJob[] => names.map((name) => ({ name, way: name === PAGES_JOB ? 'trigger' : 'other' }));
  const projects = guide.repositories
    .filter((repository) => repository.project !== undefined)
    .map((repository) => ({ repository: repository.name, jobs: jobs([...new Set([...repository.state.jobs, RESULTS_JOB, ...(guide.pages ? [PAGES_JOB] : [])])]) }));
  const results = guide.pages ? [{ repository: guide.results.path, jobs: jobs(RESULTS_REPOSITORY_JOBS) }] : [];
  const triggers = projects.some((project) => project.jobs.some((job) => job.way === 'trigger'));
  return { groups: [...projects, ...results], messages: triggers ? TRIGGER_FAILURES : [] };
}

/** The guide's page whole, but the repository's panel it shows above, which has its own view. */
export interface CiGuideScreenView {
  readonly title: CatalogText;
  readonly back: { readonly href: string; readonly name: string };
  readonly intro: CatalogText;
  readonly diagram: GuideDiagramView | null;
  /** None off GitLab and GitHub: the page says it guides those two only. */
  readonly steps: readonly GuideStepView[] | null;
  readonly trouble: GuideTroubleView | null;
}

export function ciGuideScreenViewOf(name: string, results: string, back: string, guide: CiGuide | undefined): CiGuideScreenView {
  return {
    title: catalogText('hub.guide.title', { name }),
    back: { href: back, name },
    intro: catalogText(guide?.pages === false ? 'hub.guide.introAlone' : 'hub.guide.intro', { results }),
    diagram: guide === undefined ? null : guideDiagramViewOf(guide),
    steps: guide === undefined ? null : guideStepsViewOf(guide),
    trouble: guide === undefined ? null : guideTroubleViewOf(guide),
  };
}
