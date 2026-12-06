import type { Ref } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { sequenceDetailScreenOf, sequenceScreenOf, type SequenceDiagramReading, type SequenceMessageReading, type SequenceRunReading, type SequenceSetupReading, type SequenceStepReading } from './sequence-screen-view';
import { SHOW_SEQUENCE_DETAIL_COMMAND } from '../payload/show-payload';
import { rowsTableOf } from '../payload/payload-view';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { SequenceDiagram } from './SequenceDiagram';
import { QuietSetup, SequenceSetup } from './SequenceSetup';

type Viewed = HTMLElement & { shownView?: unknown };

/** A run as the sequence reads it: the steps its trace recorded, and the diagram worked out from them. */
export interface SequenceRun extends SequenceRunReading {
  readonly sequence?: { readonly steps: readonly SequenceStepReading[] } | null;
}

/** How far the project is on the way to a trace, and where the served page declares it: none for a report on file. */
export interface SequenceSetupState {
  readonly diagnosis: SequenceSetupReading | null;
  readonly declarationAddress: string | null;
}

/**
 * The sequence of a scenario, what its run exchanged in order: the diagram, or the way to a trace, or why there is
 * none. Its details open in the payload's dialog.
 */
export function Sequence({
  run,
  project,
  setup,
}: {
  readonly run: SequenceRun | undefined;
  readonly project: string | undefined;
  readonly setup: SequenceSetupState;
}) {
  const { translate, commands } = usePageContext();
  const screen = sequenceScreenOf(run, setup.diagnosis, setup.declarationAddress !== null);
  const anchor = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const container = anchor.current?.parentElement as Viewed | null | undefined;
    if (container) container.shownView = screen;
  });
  const showDetail = (message: SequenceMessageReading, stepIndex: number) => {
    const step = run?.sequence?.steps[stepIndex] as SequenceStepReading;
    commands[SHOW_SEQUENCE_DETAIL_COMMAND]?.(
      sequenceDetailScreenOf(message, step, run, project, (rows) => rowsTableOf(rows as readonly Readonly<Record<string, unknown>>[])),
    );
  };
  if (screen.kind === 'setupQuiet') return <QuietSetup screen={screen} rootRef={anchor} />;
  if (screen.kind === 'setup') return <SequenceSetup screen={screen} address={setup.declarationAddress} rootRef={anchor} />;
  if (screen.kind !== 'diagram')
    return (
      <div class="uc-empty seq-empty" {...shownAt('title')} ref={anchor as Ref<HTMLDivElement>}>
        {translate(screen.title)}
        <br />
        <span class="muted" {...shownAt('hint')}>
          {translate(screen.hint)}
        </span>
      </div>
    );
  const view = run?.sequenceView as unknown as SequenceDiagramReading;
  return (
    <SequenceDiagram
      screen={screen}
      rootRef={anchor}
      open={{
        row: (index) => {
          const message = view.messages[screen.rows[index]!.message]!;
          showDetail(message, message.step);
        },
        technical: (index) => showDetail({ detail: { kind: 'span' } } as SequenceMessageReading, view.technical[index]!.step),
      }}
    />
  );
}
