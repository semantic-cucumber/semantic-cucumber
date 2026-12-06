import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { StatusShown } from './use-case-sheet-view';

/** A status of the sheet, coloured by its tone, its hint as a title when it has one. */
export function SheetStatus({ status, path }: { readonly status: StatusShown; readonly path: string }) {
  const { translate } = usePageContext();
  const hint = status.hint === undefined ? {} : { title: translate(status.hint), 'data-shown-title': `${path}.hint` };
  return (
    <span class={status.tone} {...hint} {...shownAt(`${path}.text`)}>
      {translate(status.text)}
    </span>
  );
}
