import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useExplorer, useExplorerScenario, type ExplorerFollowed } from '../../../store/use-explorer';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { ReplayPlayer } from '../replay/ReplayPlayer';
import type { ReplayScenario } from '../replay/replay-reading';
import { LINK_SCRIPT_COMMAND } from '../script/script-commands';
import { Sequence, type SequenceRun, type SequenceSetupState } from '../sequence/Sequence';
import { crossLanesOf, crossLanesScreenOf, type CrossLinkReading } from './cross-lanes';
import { effectLabelSaidOf } from '../../../../../../../ui/text/case-labels';
import { useShowPayload } from '../payload/show-payload';
import { useCommand } from '../../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { markupTranslatorOf } from '../../../../../../../shell/translation/markup-translation';
import { shownAt } from '../../../../../../../ui/text/shown';
import { observedOf, type BoxChoice, type BoxModel } from './box-reading';
import { drawWires, noteForward } from './box-wires';
import { DownstreamLanes, RevealButton, UpstreamLanes } from './BoxLanes';
import { sceneOf, statusClass, ZoomableService } from './InlineBox';
import { SceneCalls, SceneHttp, SceneOutput, SceneReturn, SceneTile, SceneTriggered, SeveralHandlers, UnmockedQueriesNote, type ShowPayloads } from './SceneParts';
import { severalActsNoticeOf } from './several-acts-notice';
import { SeveralActsBox } from './SeveralActsBox';

/** The command the frame of the Box redraws its wires by, once it zoomed the Box to fit. */
const DRAW_BOX_WIRES_COMMAND = 'drawBoxWires';

type Viewed = HTMLElement & { shownView?: unknown };

const EMBEDDED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('embed');

const NO_SEQUENCE_SETUP: SequenceSetupState = { diagnosis: null, declarationAddress: null };

/**
 * The scenario the explorer shows, in the view it is shown in: its Box (what starts it, what it reads, the use case, what
 * it writes, and the lanes towards the other services its events cross), its sequence, or its replay. Each time the
 * reader asks for a scenario, its view is drawn anew.
 */
export function BoxScreen({ view }: { readonly view: BoxModel }) {
  const { actions } = usePageContext();
  const followed = useExplorer();
  const shown = useExplorerScenario(view as never);
  const onPayloads: ShowPayloads = useShowPayload();
  if (followed === null || shown === null) return null;
  const scenario = shown.scenario as BoxChoice['scenario'] | undefined;
  if (scenario === undefined) return <EmptyBox />;
  const drawing = followed.state.shown;
  if (shown.view === 'sequence')
    return (
      <Sequence
        key={drawing}
        run={view.execution?.byScenario[runKeyOf(scenario)] as SequenceRun | undefined}
        project={view.project}
        setup={(actions['sequenceSetup'] as SequenceSetupState | undefined) ?? NO_SEQUENCE_SETUP}
      />
    );
  if (shown.view === 'replay')
    return <BoxReplay key={drawing} model={view as unknown as ReportModel} scenario={scenario as unknown as ReplayScenario} followed={followed} />;
  const run = view.execution?.byScenario[runKeyOf(scenario)] as { readonly replay?: unknown } | undefined;
  // The sequence view tells how to get a trace when the run recorded none: it is always worth offering.
  const notice = severalActsNoticeOf(scenario as { readonly playedActs?: readonly string[] }, { sequence: true, replay: Boolean(run?.replay) });
  if (notice !== null) return <SeveralActsBox key={drawing} notice={notice} onSee={(seen) => followed.explorer.view(seen)} />;
  const crossLinks = (actions['crossLinks'] as readonly CrossLinkReading[] | undefined) ?? [];
  return <BoxScene key={drawing} model={view} choice={{ scenario, headed: shown.headed }} crossLinks={crossLinks} onPayloads={onPayloads} />;
}

function EmptyBox() {
  const { translateKey } = usePageContext();
  return <p class="uc-empty">{translateKey('explore.noScenario')}</p>;
}

/** The replay of the scenario shown, from the frame a capture asked for it; the frame asked for another is forgotten. */
function BoxReplay({ model, scenario, followed }: { readonly model: ReportModel; readonly scenario: ReplayScenario; readonly followed: ExplorerFollowed }) {
  const key = runKeyOf(scenario as never);
  const asked = followed.state.replayFrom;
  useLayoutEffect(() => {
    if (asked !== null && asked.scenario !== key) followed.explorer.replayFrom(null);
  }, [asked, key]);
  return (
    <ReplayPlayer
      model={model}
      scenario={scenario}
      startFrame={asked !== null && asked.scenario === key ? asked.frame : 0}
      onSeeBox={() => followed.explorer.showBoxFor(key)}
    />
  );
}

/** The scene of the scenario chosen, its wires drawn over it once laid out, and redrawn as it moves. */
function BoxScene(props: {
  readonly model: BoxModel;
  readonly choice: BoxChoice;
  readonly crossLinks: readonly CrossLinkReading[];
  readonly onPayloads: ShowPayloads;
}) {
  const { translate, translateKey, commands, locale } = usePageContext();
  const { model, choice, onPayloads } = props;
  const scenario = choice.scenario;
  const { stage, scene } = sceneOf(scenario, model, model, choice.headed, false, translate);
  const lanes =
    props.crossLinks.length === 0
      ? null
      : crossLanesScreenOf(crossLanesOf(scenario, observedOf(scenario, model), props.crossLinks, model.project), effectLabelSaidOf);
  const [revealed, setRevealed] = useState({ down: EMBEDDED, up: EMBEDDED });
  const stageRef = useRef<HTMLDivElement>(null);
  const redraw = () => {
    if (stageRef.current !== null) drawWires(stageRef.current, translateKey('box.authorQuestion'));
  };
  useCommand(DRAW_BOX_WIRES_COMMAND, redraw);
  useLayoutEffect(() => {
    const element = stageRef.current!;
    (element.parentElement as Viewed).shownView = scene;
    const observer = new ResizeObserver(() => redraw());
    observer.observe(element);
    window.addEventListener('resize', redraw);
    // The Box may be drawn after the script wrote the scenario's steps: the script links them to its nodes once these exist.
    commands[LINK_SCRIPT_COMMAND]?.();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', redraw);
    };
  }, []);
  useLayoutEffect(redraw);
  const core = scene.core;
  const reveal = (direction: 'down' | 'up') => setRevealed((before) => ({ ...before, [direction]: true }));
  const flashScript = (event: Event) => {
    event.stopPropagation();
    const script = document.getElementById('ucScript');
    if (script === null) return;
    script.scrollIntoView({ behavior: 'smooth', block: 'center' });
    script.querySelectorAll<HTMLElement>('.gk-hasw').forEach((line) => {
      line.classList.remove('gk-flash');
      void line.offsetWidth;
      line.classList.add('gk-flash');
    });
  };
  const questioned = (event: Event) => {
    if ((event.target as Element).closest('.wire-question')) noteForward(document);
  };
  const questionedByKey = (event: KeyboardEvent) => {
    if ((event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('.wire-question')) {
      event.preventDefault();
      noteForward(document);
    }
  };
  return (
    <>
      <div
        class={`uc-stage${lanes !== null && revealed.down && lanes.downstream.length > 0 ? ' has-xs' : ''}${lanes !== null && revealed.up && lanes.upstream.length > 0 ? ' has-xu' : ''}${scene.returns.length > 0 ? ' has-returns' : ''}`}
        id="ucStage"
        ref={stageRef}
        {...(scene.returns.length > 0 ? { style: { '--returns': String(scene.returns.length) } } : {})}
      >
        <svg class="uc-wires" id="ucWires" onClick={questioned} onKeyDown={questionedByKey}></svg>
        {lanes === null ? null : <UpstreamLanes screen={lanes} shown={revealed.up} onPayloads={onPayloads} />}
        <div class={`uc-actorbox${stage.eventTriggered ? ' uc-actorbox-event' : ''}`}>
          <div class="uc-actors">
            <SceneTriggered trigger={scene.trigger} onPayloads={onPayloads} />
          </div>
          {lanes === null || revealed.up ? null : <RevealButton screen={lanes} direction="up" onReveal={() => reveal('up')} />}
        </div>
        <div class="uc-side uc-in">
          <div class="uc-h" {...shownAt('headings.inputs')}>
            {translate(scene.headings.inputs)}
          </div>
          {scene.inputs.length > 0 ? (
            scene.inputs.map((tile, i) => <SceneTile tile={tile} path={`inputs.${i}`} onPayloads={onPayloads} />)
          ) : (
            <div class="uc-empty" {...shownAt('noInput')}>
              {translate(scene.noInput!)}
            </div>
          )}
        </div>
        <div class={`uc-core${core.draft ? ' uc-core-draft' : ''}`} id="ucCore">
          {core.draft ? (
            <div class="uc-draft-wm">
              <span {...shownAt('core.draft.watermark')}>{translate(core.draft.watermark)}</span>
            </div>
          ) : null}
          {core.status ? (
            <span class={`uc-status ${statusClass(core.status.status)}`} {...shownAt('core.status.label')}>
              {translate(core.status.label)}
            </span>
          ) : null}
          <div class="uc-core-t" {...shownAt('core.kind')}>
            {translate(core.kind)}
          </div>
          <div class="uc-core-name" {...shownAt('core.name')}>
            {core.name}
          </div>
          {core.sub ? (
            <div class="uc-core-sub" {...shownAt('core.sub.text')}>
              {core.sub.route ? <code>{core.sub.text}</code> : core.sub.text}
            </div>
          ) : null}
          {core.draft ? (
            <button
              type="button"
              class="uc-draft-banner"
              id="ucDraftBanner"
              {...shownAt('core.draft.banner')}
              dangerouslySetInnerHTML={{ __html: markupTranslatorOf(translateKey, locale)(core.draft.banner) }}
              onClick={flashScript}
            />
          ) : null}
        </div>
        <div class="uc-side uc-out">
          <div class="uc-h" {...shownAt('headings.outputs')}>
            {translate(scene.headings.outputs)}
          </div>
          {scene.outputs.length > 0 ? (
            scene.outputs.map((output, i) => <SceneOutput output={output} path={`outputs.${i}`} onPayloads={onPayloads} />)
          ) : (
            <div class="uc-empty" {...shownAt('noOutput')}>
              {translate(scene.noOutput!)}
            </div>
          )}
          {lanes === null || revealed.down ? null : <RevealButton screen={lanes} direction="down" onReveal={() => reveal('down')} />}
        </div>
        {lanes === null ? null : (
          <DownstreamLanes
            screen={lanes}
            shown={revealed.down}
            onPayloads={onPayloads}
            serviceOf={(target, sub, path) => (
              <ZoomableService target={target} sub={sub} path={path} host={model} headed={choice.headed} onPayloads={onPayloads} onDrawn={redraw} />
            )}
          />
        )}
        {scene.http ? <SceneHttp http={scene.http} inline={false} path="http." onPayloads={onPayloads} /> : null}
        {scene.returns.map((back, i) => (
          <SceneReturn back={back} path={`returns.${i}`} onPayloads={onPayloads} />
        ))}
      </div>
      {scene.unmocked ? <UnmockedQueriesNote note={scene.unmocked} /> : null}
      {scene.handlers ? <SeveralHandlers note={scene.handlers} /> : null}
      <SceneCalls scene={scene} path="" onPayloads={onPayloads} />
    </>
  );
}
