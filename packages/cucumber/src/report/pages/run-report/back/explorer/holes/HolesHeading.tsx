import { usePageContext } from '../../../../../shell/start/page-context';

/** The way back from the holes' window to the summary: it closes the window. */
export function HolesBack() {
  const { translateKey } = usePageContext();
  const close = (event: Event) => ((event.currentTarget as HTMLElement).closest('dialog') as HTMLDialogElement | null)?.close();
  return (
    <button type="button" class="holes-ov-back" id="holesOverlayClose" onClick={close}>
      {'← '}
      <span data-i18n="holes.backHome">{translateKey('holes.backHome')}</span>
    </button>
  );
}

/** The head of the holes' window: what it lists, and why a hole matters. */
export function HolesHead() {
  const { translateKey } = usePageContext();
  return (
    <div>
      <p class="eyebrow" data-i18n="holes.eyebrow">
        {translateKey('holes.eyebrow')}
      </p>
      <h2 class="view-title" data-i18n="holes.title">
        {translateKey('holes.title')}
      </h2>
      <p class="view-lede" data-i18n-html="holes.sub" dangerouslySetInnerHTML={{ __html: translateKey('holes.sub') }} />
    </div>
  );
}
