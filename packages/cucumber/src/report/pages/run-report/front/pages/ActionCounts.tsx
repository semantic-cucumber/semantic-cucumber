import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import type { ActionCountLine } from './action-counts';

export function ActionCounts({ lines, path }: { readonly lines: readonly ActionCountLine[]; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {lines.map((line, at) => (
        <span class="fp-count" title={translate(line.hint)} data-shown-title={`${path}.${at}.hint`} {...shownAt(`${path}.${at}.text`)} dangerouslySetInnerHTML={{ __html: translate(line.text) }} />
      ))}
    </>
  );
}
