import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { SequenceDetailScreen } from '../sequence/sequence-screen-view';
import { payloadViewOf, type PayloadEffect, type PayloadView, type SamplesView } from './payload-view';
import { useCommand } from '../../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { PayloadEffects } from './PayloadEffects';
import { SequenceDetail, type SequenceDetailShown } from './SequenceDetail';
import { SHOW_PAYLOAD_COMMAND, SHOW_SEQUENCE_DETAIL_COMMAND } from './show-payload';

type Shown = { readonly kind: 'payload'; readonly view: PayloadView } | { readonly kind: 'sequence'; readonly detail: SequenceDetailShown };

/**
 * The dialog of what a system really received: the effects handed to it, or the detail of a message of the sequence.
 * Each opening is drawn anew, as the page wrote it; closed, it keeps the last one drawn.
 */
export function PayloadDialog() {
  const { translateKey } = usePageContext();
  const head = useRef<HTMLDivElement>(null);
  const [shown, show] = useState<{ readonly opening: number; readonly content: Shown } | null>(null);
  const dialog = () => head.current?.parentElement as HTMLDialogElement | null | undefined;
  const open = (content: Shown) => {
    show((now) => ({ opening: (now?.opening ?? 0) + 1, content }));
    const opened = dialog();
    if (opened && !opened.open) opened.showModal();
  };
  const showPayload = (payloads: readonly PayloadEffect[]) => open({ kind: 'payload', view: payloadViewOf(payloads) });
  useCommand(SHOW_PAYLOAD_COMMAND, showPayload);
  useCommand(SHOW_SEQUENCE_DETAIL_COMMAND, (detail: SequenceDetailScreen<SamplesView>) =>
    detail.kind === 'effects' ? showPayload(detail.payloads as readonly PayloadEffect[]) : open({ kind: 'sequence', detail }),
  );

  useLayoutEffect(() => {
    const opened = dialog();
    if (opened && shown !== null) Object.assign(opened, { shownView: shown.content.kind === 'payload' ? shown.content.view : shown.content.detail });
  }, [shown]);
  useLayoutEffect(() => {
    const opened = dialog();
    if (!opened) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) opened.close();
    };
    opened.addEventListener('click', closeOnBackdrop);
    return () => opened.removeEventListener('click', closeOnBackdrop);
  }, []);

  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <h4 class="uc-dlg-h" data-i18n="dialog.payload">
          {translateKey('dialog.payload')}
        </h4>
        <button
          type="button"
          class="uc-dlg-x"
          id="ucPayloadClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog()?.close()}
        >
          ×
        </button>
      </div>
      <div id="ucPayloadBody">
        {shown?.content.kind === 'payload' && <PayloadEffects key={shown.opening} view={shown.content.view} />}
        {shown?.content.kind === 'sequence' && <SequenceDetail key={shown.opening} detail={shown.content.detail} />}
      </div>
    </>
  );
}
