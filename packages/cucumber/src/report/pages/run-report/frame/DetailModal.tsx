import type { ComponentChildren, RefObject } from 'preact';
import { usePageContext } from '../../../shell/start/page-context';

/** The frame of the sheet dialog: a button to close it, and the body the sheet is drawn in. */
export function DetailModal({
  frame,
  onClose,
  ids = { close: 'closeDetail', body: 'detailBody' },
  children,
}: {
  readonly frame: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  /** Each dialog framed so names its button and body apart: two of them are in the page at once. */
  readonly ids?: { readonly close: string; readonly body: string };
  readonly children: ComponentChildren;
}) {
  const { translateKey } = usePageContext();
  return (
    <article ref={frame}>
      <header>
        <button data-i18n-aria-label="dialog.close" {...{ rel: 'prev' }} id={ids.close} class="sheet-close" aria-label={translateKey('dialog.close')} onClick={onClose}></button>
        <div id={ids.body}>{children}</div>
      </header>
    </article>
  );
}
