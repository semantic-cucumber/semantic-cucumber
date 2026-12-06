import type { RunViewAtLoad } from '../project-home-view';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { LiveStep } from './LiveStep';
import type { CopyButton as CopyButtonName, RunConsole } from './run-console-state';
import { CopyButton, RunActions, RunHead } from './RunControls';
import { RunFailure } from './RunFailure';
import { RunProgress } from './RunProgress';

/** What the run view does on the reader's gestures. */
export interface RunGestures {
  readonly onStop: () => void;
  readonly onRelaunch: () => void;
  readonly onBack: () => void;
  readonly onCopy: (button: CopyButtonName, text: string) => void;
}

/** A run followed on its project's page: its status, its bar, its stop, its failure, its console, what to do after. */
export function RunView({ runView, run, gestures }: { readonly runView: RunViewAtLoad; readonly run: RunConsole; readonly gestures: RunGestures }) {
  const { translate } = usePageContext();
  const consoleElement = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (consoleElement.current !== null) consoleElement.current.scrollTop = consoleElement.current.scrollHeight;
  }, [run.entries.length]);
  return (
    <section class="runview" id="runview" hidden={!run.focused}>
      <RunHead runView={runView} spinning={run.focused ? run.spinning : null} status={run.status} stop={run.stop} onStop={gestures.onStop} />
      <RunProgress bar={run.progress} />
      <div class="run-forced" id="runForced" hidden={!run.forcedShown}>
        <p {...shownAt('runView.forced')}>{translate(runView.forced)}</p>
        {runView.down !== null && (
          <div class="fail-command">
            <span {...shownAt('runView.down.said')}>{translate(runView.down.said)}</span>
            <code id="downCommand" {...shownAt('runView.down.command')}>
              {runView.down.command}
            </code>
            <CopyButton
              id="downCopy"
              copy={run.copies.down}
              path="runView.down.copy"
              label={translate(runView.down.copy)}
              onCopy={() => gestures.onCopy('down', runView.down!.command)}
            />
          </div>
        )}
      </div>
      <RunFailure
        runView={runView}
        failure={run.failure}
        shown={run.failureShown}
        commandCopy={run.copies.failCommand}
        onCopyCommand={(command) => gestures.onCopy('failCommand', command)}
      />
      <div class="console-frame">
        <CopyButton
          id="consoleCopy"
          extraClass=" console-copy"
          copy={run.copies.console}
          path="runView.consoleCopy"
          label={translate(runView.consoleCopy)}
          onCopy={() => gestures.onCopy('console', run.raw.join(''))}
        />
        <div class="console" id="runConsole" ref={consoleElement} {...(run.consoleMarked ? shownAt('live.text') : {})}>
          {run.entries.map((entry, index) =>
            entry.kind === 'text' ? entry.text : <LiveStep key={`${run.generation}-${index}`} line={entry.line} path={`live.lines.${entry.index}`} />,
          )}
        </div>
      </div>
      <RunActions runView={runView} shown={run.actionsShown} reportShown={run.reportShown} onRelaunch={gestures.onRelaunch} onBack={gestures.onBack} />
    </section>
  );
}
