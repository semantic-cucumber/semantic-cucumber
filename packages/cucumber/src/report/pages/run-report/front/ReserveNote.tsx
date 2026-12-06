import type { CatalogText } from '../../../../support/view-text';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';

/** The reserve a screen says before its figures, when the run recorded the gestures of only some scenarios. */
export function ReserveNote({ reserve, path }: { readonly reserve: CatalogText | null; readonly path: string }) {
  const { translate } = usePageContext();
  if (reserve === null) return null;
  return <p class="fh-acts-note" {...shownAt(path)} dangerouslySetInnerHTML={{ __html: translate(reserve) }} />;
}
