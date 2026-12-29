import { createContext, type ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { GuideStepId } from '../../../../workspace/sharing/ci/ci-guide';
import type { GithubDiagramView, GitlabDiagramView, GuideDiagramView } from '../ci-guide-view';

const WIDTH = 780;
const BOX_WIDTH = 310;
const RESULTS_X = WIDTH - BOX_WIDTH;
const GAP = 18;
const TITLE_Y = 26;
const GITLAB_BOX_HEIGHT = 184;
// The arrows run level: the results' rows face the project's jobs that reach them.
const GITLAB_ROW = { tests: 62, artifacts: 94, publish: 126, pages: 158 };
const GITLAB_RESULTS_ROW = { allowlist: 94, accepts: 126, pages: 158 };
const GITHUB_ROW = { tests: 62, artifacts: 94, workflow: 126, after: 144, token: 176 };
const GITHUB_RESULTS_ROW = { accepts: 126, pages: 158 };

/** What the page marks on the badges: the steps done, the step pointed at. None where nothing follows the steps. */
export interface BadgeMarks {
  readonly done: ReadonlySet<string>;
  readonly lit: string | null;
}

export const BadgeMarksContext = createContext<BadgeMarks>({ done: new Set(), lit: null });

/** A step's number, leading to the step; the page marks it done, and lights it while the step is pointed at. */
function Badge({ id, number, x, y, path }: { readonly id: GuideStepId; readonly number: number; readonly x: number; readonly y: number; readonly path: string }) {
  const marks = useContext(BadgeMarksContext);
  return (
    <a href={`#guide-${id}`} class={`gd-badge${marks.done.has(id) ? ' done' : ''}${marks.lit === id ? ' lit' : ''}`} data-guide-badge={id}>
      <circle cx={x} cy={y} r="10" />
      <text x={x} y={y + 4} {...shownAt(`${path}.numbers.${id}`)}>
        {number}
      </text>
    </a>
  );
}

function Row(props: {
  readonly id: GuideStepId;
  readonly number: number;
  readonly y: number;
  readonly label: ComponentChildren;
  readonly path: string;
  readonly code?: boolean;
}) {
  const { id, number, y, label, path, code = false } = props;
  return (
    <>
      <Badge id={id} number={number} x={24} y={y - 4} path={path} />
      <text class={code ? 'gd-code' : 'gd-label'} x="40" y={y}>
        {label}
      </text>
    </>
  );
}

function Box({ height }: { readonly height: number }) {
  return <rect class="gd-box" x="0.5" y="0.5" width={BOX_WIDTH - 1} height={height - 1} />;
}

function Title({ name, path }: { readonly name: string; readonly path: string }) {
  return (
    <>
      <text class="gd-title" x="14" y={TITLE_Y} {...shownAt(path)}>
        {name}
      </text>
      <line class="gd-rule" x1="0" x2={BOX_WIDTH} y1="38" y2="38" />
    </>
  );
}

/** A level arrow between the boxes, its words at its middle. */
function Arrow({ y, label, side }: { readonly y: number; readonly label: string; readonly side: 'above' | 'below' }) {
  return (
    <>
      <line class="gd-arrow" x1={BOX_WIDTH} y1={y} x2={RESULTS_X - 2} y2={y} marker-end="url(#gdArrow)" />
      <text class="gd-arrow-label" x={(BOX_WIDTH + RESULTS_X) / 2} y={side === 'above' ? y - 8 : y + 16}>
        {label}
      </text>
    </>
  );
}

function stackedHeight(projects: number, boxHeight: number): number {
  return projects * boxHeight + (projects - 1) * GAP;
}

function gitlabHeight(view: GitlabDiagramView): number {
  return stackedHeight(view.projects.length, GITLAB_BOX_HEIGHT);
}

const GITHUB_BOX_HEIGHT = GITHUB_ROW.token + 24;

function githubHeight(view: GithubDiagramView): number {
  return stackedHeight(view.projects.length, GITHUB_BOX_HEIGHT);
}

/** Each code repository's jobs publishing then rebuilding the pages; the results repository, what it allows. */
function GitlabWay({ view, path }: { readonly view: GitlabDiagramView; readonly path: string }) {
  const { translateKey } = usePageContext();
  const numbers = view.numbers;
  return (
    <>
      {view.projects.map((name, index) => {
        const top = index * (GITLAB_BOX_HEIGHT + GAP);
        return (
          <>
            <g class="gd-project" transform={`translate(0 ${top})`}>
              <Box height={GITLAB_BOX_HEIGHT} />
              <Title name={name} path={`${path}.projects.${index}`} />
              <text class="gd-label" x="40" y={GITLAB_ROW.tests}>
                {translateKey('hub.guide.diagram.tests')}
              </text>
              <Row id="pipeline" number={numbers.pipeline} y={GITLAB_ROW.artifacts} label={translateKey('hub.guide.diagram.artifacts')} path={path} />
              <Row id="pipeline" number={numbers.pipeline} y={GITLAB_ROW.publish} label={translateKey('hub.guide.diagram.publish')} path={path} />
              {view.pages && <Row id="pipeline" number={numbers.pipeline} y={GITLAB_ROW.pages} label={translateKey('hub.guide.diagram.pagesJob')} path={path} />}
            </g>
            <Arrow y={top + GITLAB_ROW.publish - 4} label={translateKey('hub.guide.diagram.pushes')} side="above" />
            {view.pages && <Arrow y={top + GITLAB_ROW.pages - 4} label={translateKey('hub.guide.diagram.rebuilds')} side="below" />}
          </>
        );
      })}
      {/* Another code repository's arrows land on the results' box below its rows: into the same repository all the same. */}
      <g class="gd-results" transform={`translate(${RESULTS_X} 0)`}>
        <Box height={gitlabHeight(view)} />
        <Title name={view.results} path={`${path}.results`} />
        <Row id="allowlist" number={numbers.allowlist} y={GITLAB_RESULTS_ROW.allowlist} label={translateKey('hub.guide.diagram.allowlist')} path={path} />
        <Row id="push" number={numbers.push} y={GITLAB_RESULTS_ROW.accepts} label={translateKey('hub.guide.diagram.accepts')} path={path} />
        <Row id="wait" number={numbers.wait} y={GITLAB_RESULTS_ROW.pages} label={translateKey(view.pages ? 'hub.guide.diagram.pages' : 'hub.guide.diagram.received')} path={path} />
      </g>
    </>
  );
}

/**
 * Each code repository's results workflow, started when its tests end, pushing with the token its secret holds; the
 * results repository, whose push starts its own pages workflow: no second arrow, a token's push starts workflows.
 */
function GithubWay({ view, path }: { readonly view: GithubDiagramView; readonly path: string }) {
  const { translateKey } = usePageContext();
  const numbers = view.numbers;
  return (
    <>
      {view.projects.map((name, index) => {
        const top = index * (GITHUB_BOX_HEIGHT + GAP);
        return (
          <>
            <g class="gd-project" transform={`translate(0 ${top})`}>
              <Box height={GITHUB_BOX_HEIGHT} />
              <Title name={name} path={`${path}.projects.${index}`} />
              <text class="gd-label" x="40" y={GITHUB_ROW.tests}>
                {translateKey('hub.guide.diagram.github.tests')}
              </text>
              <Row id="pipeline" number={numbers.pipeline} y={GITHUB_ROW.artifacts} label={translateKey('hub.guide.diagram.github.artifacts')} path={path} />
              <Row id="pipeline" number={numbers.pipeline} y={GITHUB_ROW.workflow} label={translateKey('hub.guide.diagram.github.workflow')} path={path} />
              <text class="gd-note" x="40" y={GITHUB_ROW.after}>
                {translateKey('hub.guide.diagram.github.after')}
              </text>
              <Row
                id="token"
                number={numbers.token}
                y={GITHUB_ROW.token}
                label={
                  <>
                    {translateKey('hub.guide.diagram.github.secret')} <tspan {...shownAt(`${path}.hubSecret`)}>{view.hubSecret}</tspan>
                  </>
                }
                path={path}
                code
              />
            </g>
            <Arrow y={top + GITHUB_ROW.workflow - 4} label={translateKey('hub.guide.diagram.pushes')} side="above" />
          </>
        );
      })}
      <g class="gd-results" transform={`translate(${RESULTS_X} 0)`}>
        <Box height={githubHeight(view)} />
        <Title name={view.results} path={`${path}.results`} />
        <Row id="token" number={numbers.token} y={GITHUB_RESULTS_ROW.accepts} label={translateKey('hub.guide.diagram.github.accepts')} path={path} />
        <Row id="wait" number={numbers.wait} y={GITHUB_RESULTS_ROW.pages} label={translateKey(view.pages ? 'hub.guide.diagram.github.pages' : 'hub.guide.diagram.received')} path={path} />
      </g>
    </>
  );
}

/** The way the results go, as the forge runs it: a badge per step of the guide where it acts, marked done by the page. */
export function GuideDiagram({ view, path = 'diagram' }: { readonly view: GuideDiagramView; readonly path?: string }) {
  const { translateKey } = usePageContext();
  const height = view.forge === 'github' ? githubHeight(view) : gitlabHeight(view);
  return (
    <figure class="guide-diagram">
      <svg viewBox={`0 0 ${WIDTH} ${height + 2}`} role="img" aria-label={translateKey('hub.guide.diagram.title')}>
        <defs>
          <marker id="gdArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path class="gd-head" d="M0 0L10 5L0 10z" />
          </marker>
        </defs>
        {view.forge === 'github' ? <GithubWay view={view} path={path} /> : <GitlabWay view={view} path={path} />}
      </svg>
      <figcaption>{translateKey('hub.guide.diagram.title')}</figcaption>
    </figure>
  );
}
