import { useEffect, useState } from 'preact/hooks';
import { shownAt } from '../../../ui/text/shown';

/**
 * A page of its own, not a dialog: the guide is followed over hours, between GitLab, the editor and the pipeline. Its
 * page takes a few seconds, the server reading the results repository in a clone: the link spins meanwhile, and no
 * longer once the page is shown again from the history.
 */
export function GuideLink(props: { readonly href: string; readonly classes: string; readonly said: string; readonly path: string }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const back = () => setBusy(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  return (
    <a
      class={busy ? `${props.classes} busy` : props.classes}
      href={props.href}
      data-guide-link=""
      {...shownAt(props.path)}
      {...(busy ? { 'aria-busy': 'true' } : {})}
      onClick={() => setBusy(true)}
    >
      {props.said}
    </a>
  );
}
