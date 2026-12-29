import { openServerText } from '../../../shell/served/server-text';
import type { RunViewAtLoad } from '../project-home-view';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { ConsoleFailure, CopyState } from './run-console-state';
import { CopyButton } from './RunControls';

/** A run that stopped before its scenarios: the likely cause, what to do and the command, the facts, the end of its log. */
export function RunFailure({
  runView,
  failure,
  shown,
  commandCopy,
  onCopyCommand,
}: {
  readonly runView: RunViewAtLoad;
  readonly failure: ConsoleFailure | null;
  readonly shown: boolean;
  readonly commandCopy: CopyState;
  readonly onCopyCommand: (command: string) => void;
}) {
  const { translate } = usePageContext();
  const failed = failure?.said;
  const diagnosis = failure?.lastDiagnosis ?? null;
  const command = diagnosis?.command ?? '';
  return (
    <div class="runfail" id="runFailure" hidden={!shown}>
      <p class="fail-reason" id="failReason" {...(failed === undefined ? {} : shownAt('live.failure.reason'))}>
        {failed?.reason ?? ''}
      </p>
      <div class="fail-cause" id="failCause" hidden={failed === undefined ? true : failed.diagnosis === null}>
        <span class="fail-label" {...shownAt('runView.cause')}>
          {translate(runView.cause)}
        </span>
        <p class="fail-cause-text" id="failCauseText" {...(diagnosis === null ? {} : shownAt('live.failure.diagnosis.cause'))}>
          {diagnosis?.cause ?? ''}
        </p>
        <p class="fail-action">
          <span class="fail-label-inline" {...shownAt('runView.action')}>
            {translate(runView.action)}
          </span>{' '}
          <span id="failAction" {...(diagnosis === null ? {} : shownAt('live.failure.diagnosis.action'))}>
            {diagnosis?.action ?? ''}
          </span>
        </p>
        <div class="fail-command" id="failCommand" hidden={diagnosis === null ? true : diagnosis.command === null}>
          <code id="failCommandText" {...(diagnosis === null ? {} : shownAt('live.failure.diagnosis.command'))}>
            {command}
          </code>
          <CopyButton id="failCommandCopy" copy={commandCopy} path="runView.copy" label={translate(runView.copy)} onCopy={() => onCopyCommand(command)} />
        </div>
      </div>
      <dl class="fail-facts" id="failFacts">
        {failed?.facts.map((fact, index) => (
          <>
            <dt {...shownAt(`live.failure.facts.${index}.label`)}>{fact.label}</dt>
            <dd {...shownAt(`live.failure.facts.${index}.value`)}>{fact.value}</dd>
          </>
        ))}
      </dl>
      <LogTail runView={runView} failure={failure} />
    </div>
  );
}

/** The end of the log a failed run named, and where the whole log opens when the page can open it. */
function LogTail({ runView, failure }: { readonly runView: RunViewAtLoad; readonly failure: ConsoleFailure | null }) {
  const { translate } = usePageContext();
  const tail = failure?.said.tail;
  return (
    <div class="fail-tail" id="failTail" hidden={tail === undefined ? true : !tail.shown}>
      <div class="fail-tail-head">
        <span id="failTailTitle" {...(tail === undefined ? {} : shownAt('live.failure.tail.title'))}>
          {tail?.title ?? ''}
        </span>
        {runView.openLog !== null && (
          <a
            id="failLogLink"
            target="_blank"
            rel="noopener"
            {...shownAt('runView.openLog')}
            hidden={failure === null ? undefined : failure.said.logHref === null}
            href={failure?.lastLogHref ?? undefined}
            onClick={(event) => {
              event.preventDefault();
              if (failure?.lastLogHref) void openServerText(failure.lastLogHref);
            }}
          >
            {translate(runView.openLog)}
            <span aria-hidden="true"> ↗</span>
          </a>
        )}
      </div>
      <pre id="failTailText" {...(tail === undefined ? {} : shownAt('live.failure.tail.text'))}>
        {tail?.text ?? ''}
      </pre>
    </div>
  );
}
