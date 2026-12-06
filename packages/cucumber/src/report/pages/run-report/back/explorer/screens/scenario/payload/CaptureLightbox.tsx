import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCommand } from '../../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../../shell/start/page-context';

/** The command that enlarges a capture of a payload. */
export const ENLARGE_CAPTURE_COMMAND = 'enlargeCapture';

/** A capture enlarged over the page; any click closes it. */
export function CaptureLightbox() {
  const { translateKey } = usePageContext();
  const image = useRef<HTMLImageElement>(null);
  const [source, show] = useState<string | null>(null);
  const dialog = () => image.current?.parentElement as HTMLDialogElement | null | undefined;
  useCommand(ENLARGE_CAPTURE_COMMAND, (src: string) => {
    show(src);
    dialog()?.showModal();
  });
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const close = () => shown.close();
    shown.addEventListener('click', close);
    return () => shown.removeEventListener('click', close);
  }, []);
  return (
    <img
      ref={image}
      id="ucLightboxImg"
      data-i18n-alt="dialog.enlargedCapture"
      alt={translateKey('dialog.enlargedCapture')}
      {...(source === null ? {} : { src: source })}
    />
  );
}
