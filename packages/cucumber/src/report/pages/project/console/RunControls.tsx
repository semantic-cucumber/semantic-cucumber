import type { RunViewAtLoad } from '../project-home-view';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { CopyState } from './run-console-state';

/** A copy button: it says the copy done for a moment, then gives back what it said. */
export function CopyButton({
  id,
  extraClass = '',
  copy,
  path,
  label,
  onCopy,
}: {
  readonly id: string;
  readonly extraClass?: string;
  readonly copy: CopyState;
  readonly path: string;
  readonly label: string;
  readonly onCopy: () => void;
}) {
  const { translateKey } = usePageContext();
  return (
    <button class={`copy${extraClass}${copy.copied ? ' done' : ''}`} id={id} type="button" {...shownAt(copy.path ?? path)} onClick={onCopy}>
      {copy.copied ? translateKey('splash.copied') : label}
    </button>
  );
}

/** The head of the run: its spinner, its status, and the button that stops it, a gentle stop then a forced one. */
export function RunHead({
  runView,
  spinning,
  status,
  stop,
  onStop,
}: {
  readonly runView: RunViewAtLoad;
  readonly spinning: boolean | null;
  readonly status: string | null;
  readonly stop: { readonly text: string | null; readonly shown: boolean };
  readonly onStop: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <div class="runhead">
      <span id="runSpin" class="spin" hidden={spinning === null ? undefined : !spinning}></span>
      <span id="runStatus" {...shownAt(status === null ? 'runView.status' : 'live.status')}>
        {status ?? translate(runView.status)}
      </span>
      {runView.stop !== null && (
        <button
          class="btn btn-quiet run-stop"
          id="runStop"
          type="button"
          hidden={!stop.shown}
          {...shownAt(stop.text === null ? 'runView.stop' : 'live.stop')}
          onClick={onStop}
        >
          {stop.text ?? translate(runView.stop)}
        </button>
      )}
    </div>
  );
}

/** Once the run is over: its report when it wrote one, a new run, the way back to the tiles. */
export function RunActions({
  runView,
  shown,
  reportShown,
  onRelaunch,
  onBack,
}: {
  readonly runView: RunViewAtLoad;
  readonly shown: boolean;
  readonly reportShown: boolean | null;
  readonly onRelaunch: () => void;
  readonly onBack: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <div class="runactions" id="runActions" hidden={!shown}>
      <a class="btn primary" id="runReport" href={runView.reportHref} {...shownAt('runView.report')} hidden={reportShown === null ? undefined : !reportShown}>
        {translate(runView.report)}
      </a>
      <button class="btn" id="runRelaunch" type="button" {...shownAt('runView.relaunch')} onClick={onRelaunch}>
        {translate(runView.relaunch)}
      </button>
      <button class="btn" id="runBack" type="button" {...shownAt('runView.back')} onClick={onBack}>
        {translate(runView.back)}
      </button>
    </div>
  );
}
