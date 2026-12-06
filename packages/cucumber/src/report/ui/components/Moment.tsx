import { useEffect, useState } from 'preact/hooks';
import { usePageContext } from '../../shell/start/page-context';
import { shownAt } from '../text/shown';

/**
 * A moment, short, in the language of the page. Node writes it in the time zone of the machine that renders, a static
 * page's CI often in UTC: the browser writes it again in the reader's.
 */
export function Moment({ at, path, class: className }: { readonly at: number; readonly path?: string; readonly class?: string }) {
  const text = useMoment(at);
  return (
    <span class={className} {...(path === undefined ? {} : shownAt(path))} data-shown-as="date">
      {text}
    </span>
  );
}

/** A moment said short in the language of the page, said again in the reader's time zone once in the browser. */
export function useMoment(at: number | string): string {
  const { locale } = usePageContext();
  const said = () => new Date(at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  const [text, setText] = useState(said);
  useEffect(() => setText(said()), [at, locale]);
  return text;
}
