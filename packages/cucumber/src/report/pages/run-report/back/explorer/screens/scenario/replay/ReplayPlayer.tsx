import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { ReplayPlayerScreen, ReplayStepScreen } from './replay-screen-view';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { createReplayAnimator } from './replay-animation';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { keywordClassOf } from '../script/keyword-class';
import { shownAt } from '../../../../../../../ui/text/shown';
import { replayDocumentsOf, type ReplayStore } from './replay-assets';
import { OUTCOME_PAUSE, ReplayPlayback, timedFramesOf, type ReplayPlaybackFrame } from './replay-playback';
import { replayOfScenario, replayScreenFor, type ReplayScenario } from './replay-reading';
import { rrwebOfPage } from './rebuild-frame';

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The replay of a scenario: its steps beside the browser window where the run's frames are rebuilt, and the player
 * under it. Opened on the frame asked, the first by default; for a scenario without a replay, what the view says.
 */
export function ReplayPlayer({
  model,
  scenario,
  startFrame,
  onSeeBox,
}: {
  readonly model: ReportModel;
  readonly scenario: ReplayScenario;
  readonly startFrame: number;
  readonly onSeeBox: () => void;
}) {
  const { translate, translateKey } = usePageContext();
  const screen = useMemo(() => replayScreenFor(model, scenario, translateKey), [model, scenario, translateKey]);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = root.current?.parentElement;
    if (container) (container as Viewed).shownView = screen;
  }, [screen]);
  if (screen.kind === 'none')
    return (
      <div class="uc-empty view-missing" {...shownAt('text')} ref={root}>
        {`${translate(screen.text)} `}
        <button type="button" {...shownAt('seeBox')} onClick={onSeeBox}>
          {translate(screen.seeBox)}
        </button>
      </div>
    );
  return <Player model={model} scenario={scenario} screen={screen} startFrame={startFrame} root={root} />;
}

function Player({
  model,
  scenario,
  screen,
  startFrame,
  root,
}: {
  readonly model: ReportModel;
  readonly scenario: ReplayScenario;
  readonly screen: ReplayPlayerScreen;
  readonly startFrame: number;
  readonly root: { current: HTMLDivElement | null };
}) {
  const { translate, translateKey } = usePageContext();
  const frames = replayOfScenario(model, scenario)!.frames as unknown as readonly ReplayPlaybackFrame[];
  const line = useMemo(() => createReplayAnimator().timeline(timedFramesOf(frames, screen) as never, OUTCOME_PAUSE), [frames, screen]);
  const at = (time: number) => `${(line.total ? (time / line.total) * 100 : 0).toFixed(3)}%`;
  useLayoutEffect(() => {
    const documents = replayDocumentsOf(model.execution as ReplayStore | null);
    const playback = new ReplayPlayback(root.current!, frames, screen, {
      translate,
      translateKey: translateKey,
      rrweb: rrwebOfPage,
      documentOf: documents.documentOf as never,
      snapshotOf: documents.snapshotOf as never,
      scenario,
    });
    playback.start(startFrame);
    return () => playback.dispose();
  }, [screen]);
  const controls = screen.controls;
  return (
    <div class="rp" ref={root}>
      <div class="rp-legend">
        <span class="rp-real" {...shownAt('legend.real')}>
          {translate(screen.legend.real)}
        </span>
        <span class="rp-checked" {...shownAt('legend.checked')}>
          {translate(screen.legend.checked)}
        </span>
        <span class="rp-illus" {...shownAt('legend.illustrative')}>
          {translate(screen.legend.illustrative)}
        </span>
      </div>
      {screen.missing && (
        <details class="rp-missing">
          <summary {...shownAt('missing.summary')}>{translate(screen.missing.summary)}</summary>
          <div class="rp-urls" {...shownAt('missing.urls')}>
            {screen.missing.urls.map((url, index) => (
              <>
                {index > 0 && <br />}
                {url}
              </>
            ))}
          </div>
        </details>
      )}
      <div class="rp-main">
        <div class="rp-steps">
          {screen.steps.map((step, index) => (
            <ReplayStep step={step} index={index} />
          ))}
        </div>
        <div class="rp-view">
          <div class="rp-window" id="rpWindow">
            <div class="rp-screen" id="rpScreen">
              <div class="rp-address" id="rpAddress" hidden>
                <span class="rp-address-dots">
                  <i></i>
                  <i></i>
                  <i></i>
                </span>
                <div class="rp-address-field">
                  <span id="rpAddressText"></span>
                  <span class="rp-address-caret"></span>
                </div>
              </div>
              <div class="rp-stage" id="rpStage">
                <div id="rpFrame"></div>
                <div id="rpChecks"></div>
                <div class="rp-target" id="rpTarget" hidden>
                  <span id="rpTargetLabel"></span>
                </div>
                <div class="rp-target" id="rpDrop" hidden>
                  <span {...shownAt('controls.drop')}>{translate(controls.drop)}</span>
                </div>
                <div class="rp-key" id="rpKey" hidden></div>
                <div class="rp-options" id="rpOptions" hidden></div>
                <svg class="rp-cursor" id="rpCursor" viewBox="0 0 16 24" width="18" height="27" hidden aria-hidden="true">
                  <path d="M1 1 L1 19 L5.6 14.8 L8.6 22 L11.6 20.7 L8.7 13.7 L14.6 13.7 Z" />
                </svg>
              </div>
              <button type="button" class="rp-poster" id="rpPoster" aria-label={translate(screen.poster.label)}>
                <span class="rp-poster-button">
                  <svg viewBox="0 0 16 16">
                    <path d="M4 2.5v11l9-5.5z" />
                  </svg>
                </span>
                <span class="rp-poster-titles">
                  <span class="rp-poster-feature" {...shownAt('poster.feature')}>
                    {screen.poster.feature}
                  </span>
                  <span class="rp-poster-title" {...shownAt('poster.title')}>
                    {screen.poster.title}
                  </span>
                </span>
              </button>
            </div>
            <div class="rp-player" id="rpPlayer">
              <button type="button" class="rp-play" id="rpPlay" aria-label={translate(controls.play)}>
                <svg class="rp-icon-play" viewBox="0 0 16 16">
                  <path d="M4 2.5v11l9-5.5z" />
                </svg>
                <svg class="rp-icon-pause" viewBox="0 0 16 16">
                  <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />
                </svg>
                <svg class="rp-icon-replay" viewBox="0 0 16 16">
                  <path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7l1.4.5A4 4 0 1 0 8 4v2L4.8 3.3 8 .5z" />
                </svg>
              </button>
              <div class="rp-track">
                <div class="rp-now">
                  <span class="rp-now-step" id="rpNowStep"></span>
                  <span class="rp-cap" id="rpCap"></span>
                </div>
                <div class="rp-bar" id="rpBar">
                  <div class="rp-bar-fill" id="rpBarFill"></div>
                  {line.chapters.slice(1).map((chapter) => (
                    <div class="rp-bar-tick" style={`left:${at(chapter.start)}`}></div>
                  ))}
                  <div class="rp-bar-tip" id="rpBarTip" hidden></div>
                </div>
              </div>
              <div class="rp-side">
                <button
                  type="button"
                  id="rpPrev"
                  aria-label={translate(controls.previous)}
                  title={translate(controls.previousHint)}
                  data-shown-title="controls.previousHint"
                >
                  ◀
                </button>
                <button type="button" id="rpNext" aria-label={translate(controls.next)} title={translate(controls.nextHint)} data-shown-title="controls.nextHint">
                  ▶
                </button>
                <span class="rp-pos" id="rpPos"></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A step of the scenario in the list: reached by a click when a frame shows it; one made of gestures unfolds into them. */
function ReplayStep({ step, index }: { readonly step: ReplayStepScreen; readonly index: number }) {
  const { translate } = usePageContext();
  const path = `steps.${index}`;
  const sent = step.mark !== null && step.mark.label.key === 'replay.sentByPage';
  const reach = sent ? { 'data-frame': step.frame } : step.frame !== null ? {} : { disabled: true };
  return (
    <>
      <button type="button" class="rp-step" data-step={index} {...reach}>
        <span class={`gk-kw ${keywordClassOf(step.role)}`} {...shownAt(`${path}.keyword`)}>
          {step.keyword}
        </span>
        <span class="rp-step-txt" {...shownAt(`${path}.text`)}>
          {step.text}
        </span>
        {step.count !== null ? (
          <span class="rp-count" {...shownAt(`${path}.count`)}>
            {step.count}
          </span>
        ) : (
          step.mark && (
            <span class={sent ? 'rp-sent' : 'rp-off'} title={translate(step.mark.hint)} data-shown-title={`${path}.mark.hint`} {...shownAt(`${path}.mark.label`)}>
              {translate(step.mark.label)}
            </span>
          )
        )}
      </button>
      {step.gestures.length > 0 && (
        <div class="rp-gestures" data-step={index} hidden>
          {step.gestures.map((gesture, at) => (
            <button type="button" class="rp-gesture" data-frame={gesture.frame} {...shownAt(`${path}.gestures.${at}.caption`)}>
              {translate(gesture.caption)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
