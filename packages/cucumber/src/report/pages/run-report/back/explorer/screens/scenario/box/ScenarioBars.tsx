import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect } from 'preact/hooks';
import { scenarioHeadScreenOf, stacksBarOf, stacksBarScreenOf, waysBarOf, waysBarScreenOf, type HeadRun, type HeadScenario, type MatrixReading, type ScenarioHeadScreen } from './scenario-head';
import { statusSaidOf } from '../../../../../../../ui/text/case-labels';
import { isFrontCorpus, pageLabel } from '../../../../../../../../model/judgements/project/front-facet';
import { readableLabel } from '../../../../../../../ui/text/labels';
import { useExplorerScenario } from '../../../store/use-explorer';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { boxContextOf, runOfScenario, statusOfScenario, type BoxModel } from './box-reading';
import { statusClass } from './InlineBox';

type Viewed = HTMLElement & { shownView?: unknown };

/** What the head and the bars read of the report beyond the Box: its actions, the ways and stacks its run played. */
interface ExplorerModel extends BoxModel {
  readonly actions?: readonly { readonly name: string; readonly domain: string }[];
  readonly scenarios?: readonly HeadScenario[];
  readonly execution?: BoxModel['execution'] & {
    readonly variants?: Readonly<Record<string, readonly { readonly way: string; readonly status?: string }[]>>;
    readonly matrix?: MatrixReading;
  };
}

/** The container a part of the explorer is drawn in, by its id: shown only while it has something to say. */
function useContainer(id: string, shown: boolean, view: unknown): void {
  useLayoutEffect(() => {
    const container = document.getElementById(id) as Viewed | null;
    if (container === null) return;
    container.hidden = !shown;
    if (shown) container.shownView = view;
  });
}

/** Writes another handler of the event may have made are counted apart: « 0 » would say nothing was written. */
function Flow({ flow }: { readonly flow: ScenarioHeadScreen['flow'] }) {
  const { translate } = usePageContext();
  const figures = shownAt(`flow.read flow.written${flow.potential ? ' flow.potential.count' : ''}`);
  const label = (
    <span class="scn-verdict-l" {...shownAt('flow.label')}>
      {translate(flow.label)}
    </span>
  );
  if (!flow.potential)
    return (
      <>
        <b {...figures}>{`${flow.read} → ${flow.written}`}</b>
        {label}
      </>
    );
  const potential = flow.written ? `${flow.read} → ${flow.written} + ${flow.potential.count}` : `${flow.read} → ${flow.potential.count}`;
  return (
    <>
      <b {...figures}>
        {potential}
        <sup class="scn-potential" title={translate(flow.potential.title)} data-shown-title="flow.potential.title">
          ?
        </sup>
      </b>
      {label}
    </>
  );
}

/** Where the scenario is written, who plays it, and what the run could not see of its systems. */
function Provenance({ head }: { readonly head: ScenarioHeadScreen }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="scn-where" {...(head.playedBy ? shownAt('playedBy.label') : {})}>
        <code {...shownAt('where')}>{head.where}</code>
        {head.playedBy ? (
          <>
            {` · ${translate(head.playedBy.label)} `}
            <b {...shownAt('playedBy.actors')}>{head.playedBy.actors}</b>
          </>
        ) : null}
      </div>
      {head.unobserved.map((text, index) => (
        <p class="scn-unobserved" {...shownAt(`unobserved.${index}`)}>
          {translate(text)}
        </p>
      ))}
    </>
  );
}

/** The head of the scenario the explorer shows: its domain and core, its name, where it comes from, its status and flow. */
export function ScenarioHeadScreen({ view }: { readonly view: ExplorerModel }) {
  const { translate } = usePageContext();
  const shown = useExplorerScenario(view);
  const scenario = shown?.scenario as HeadScenario | undefined;
  const visible = scenario !== undefined && shown !== null && shown.headed;
  const playedActions = (view.actions ?? []).filter((action) => (view.scenarios ?? []).some((candidate) => candidate.actions.includes(action.name)));
  const head = visible
    ? scenarioHeadScreenOf(
        scenario,
        runOfScenario(scenario, view) as HeadRun | undefined,
        { ...boxContextOf(view, view, true), playedActions },
        {
          readableLabel,
          statusSaid: statusSaidOf,
          pageLabel: (route) => pageLabel(route, view.pages ?? []),
        },
      )
    : null;
  useContainer('ucHead', visible, head);
  if (head === null) return null;
  return (
    <>
      <div class="scn-head-text">
        <p class="eyebrow" {...shownAt('eyebrow')}>
          {translate(head.eyebrow)}
        </p>
        <h2 class="scn-title" {...shownAt('title')}>
          {head.title}
        </h2>
        {head.lede ? (
          <p class="scn-lede" {...shownAt('lede')}>
            {head.lede}
          </p>
        ) : null}
        <Provenance head={head} />
      </div>
      <div class="scn-verdict">
        <Flow flow={head.flow} />
        {/* One text node: Chromium spaces the letters of two adjacent nodes apart, and the badge would shift a pixel. */}
        {head.status ? (
          <span class={`scn-status ${statusClass(head.status.status)}`} {...shownAt(`status.label${head.status.duration ? ' status.duration' : ''}`)}>
            {head.status.duration ? `${translate(head.status.label)} · ${head.status.duration}` : translate(head.status.label)}
          </span>
        ) : null}
      </div>
    </>
  );
}

/** How the explorer opens a scenario the way or on the stack a chip names. */
type Reopen = (reference: HeadScenario, choice: { readonly way?: string; readonly stack?: string }) => void;

/** The switch between the ways a scenario ran; the front shows its own above the replay. */
export function ScenarioWaysScreen({ view }: { readonly view: ExplorerModel }) {
  const { translate, actions } = usePageContext();
  const shown = useExplorerScenario(view);
  const scenario = shown?.scenario as HeadScenario | undefined;
  const variantsOf = (reference: HeadScenario) => (view.execution?.variants ?? {})[runKeyOf(reference)] ?? [];
  const screen = waysBarScreenOf(
    scenario ? waysBarOf(scenario, variantsOf, (reference) => statusOfScenario(reference, view), isFrontCorpus(view.pages ?? [])) : [],
    statusSaidOf,
  );
  useContainer('ucWays', screen !== null, screen);
  if (screen === null || scenario === undefined) return null;
  const reference = scenario.wayOf ? scenario.wayOf.reference : scenario;
  const reopen = actions['reopenScenario'] as Reopen | undefined;
  return (
    <>
      <span class="fs-journey-l" {...shownAt('label')}>
        {translate(screen.label)}
      </span>
      {screen.chips.map((chip, i) => (
        <span
          class={`fs-way${chip.on ? ' on' : ''}`}
          data-way={chip.way}
          title={chip.status ? translate(chip.status.label) : ''}
          {...(chip.status ? { 'data-shown-title': `chips.${i}.status.label` } : {})}
          {...shownAt(`chips.${i}.label`)}
          onClick={() => reopen?.(reference, { way: chip.way })}
        >
          <span class={`scn-dot ${statusClass(chip.status?.status)}`}></span>
          {translate(chip.label)}
        </span>
      ))}
    </>
  );
}

/** The switch between the stacks a scenario ran on; a stack whose filter left it out is shown, greyed. */
export function ScenarioStacksScreen({ view }: { readonly view: ExplorerModel }) {
  const { translate, actions } = usePageContext();
  const shown = useExplorerScenario(view);
  const scenario = shown?.scenario as HeadScenario | undefined;
  const matrix = view.execution?.matrix;
  const screen = matrix && scenario ? stacksBarScreenOf(stacksBarOf(scenario, matrix, runKeyOf), statusSaidOf) : null;
  useContainer('ucStacks', screen !== null, screen);
  if (screen === null || scenario === undefined) return null;
  const reference = scenario.stackOf ? scenario.stackOf.reference : scenario.wayOf ? scenario.wayOf.reference : scenario;
  const reopen = actions['reopenScenario'] as Reopen | undefined;
  return (
    <>
      <span class="fs-journey-l" {...shownAt('label')}>
        {translate(screen.label)}
      </span>
      {screen.chips.map((chip, i) =>
        !chip.played ? (
          <span class="fs-way fs-way-off" title={translate(chip.title)} data-shown-title={`chips.${i}.title`} {...shownAt(`chips.${i}.stack`)}>
            {chip.stack}
          </span>
        ) : (
          <span
            class={`fs-way${chip.on ? ' on' : ''}`}
            data-stack={chip.stack}
            title={translate(chip.title)}
            data-shown-title={`chips.${i}.title`}
            {...shownAt(`chips.${i}.stack`)}
            onClick={() => reopen?.(reference, { stack: chip.stack })}
          >
            <span class={`scn-dot ${statusClass(chip.status ?? undefined)}`}></span>
            {chip.stack}
          </span>
        ),
      )}
    </>
  );
}
