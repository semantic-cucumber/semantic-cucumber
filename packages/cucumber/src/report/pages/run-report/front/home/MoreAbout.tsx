import { usePageContext } from '../../../../shell/start/page-context';
import type { CatalogText } from '../../../../../support/view-text';
import { shownAt } from '../../../../ui/text/shown';

/** How a section reads, folded under it; some explanations of the catalog carry their own markup. */
export function MoreAbout({
  more,
  path,
  markup = false,
}: {
  readonly more: { readonly summary: CatalogText; readonly body: CatalogText };
  readonly path: string;
  readonly markup?: boolean;
}) {
  const { translate } = usePageContext();
  return (
    <details class="fh-more">
      <summary {...shownAt(`${path}.summary`)}>{translate(more.summary)}</summary>
      {markup ? (
        <p {...shownAt(`${path}.body`)} dangerouslySetInnerHTML={{ __html: translate(more.body) }} />
      ) : (
        <p {...shownAt(`${path}.body`)}>{translate(more.body)}</p>
      )}
    </details>
  );
}
