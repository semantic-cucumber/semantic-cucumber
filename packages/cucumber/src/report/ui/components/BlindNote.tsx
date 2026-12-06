
import { usePageContext } from '../../shell/start/page-context';
import { escapeHtml } from '../../../support/html-escape';

/** What the report cannot show without a source: what is missing, what it costs, and the remedy, in catalogue markup. */
export function BlindNote({ source }: { readonly source: string }) {
  const { translateKey } = usePageContext();
  return (
    <div
      class="blind-note"
      dangerouslySetInnerHTML={{
        __html: `<span class="blind-what">${translateKey(`blind.${source}.what`)}</span><span class="blind-effect">${escapeHtml(translateKey(`blind.${source}.effect`))}</span><span class="blind-fix">${translateKey(`blind.${source}.fix`)}</span>`,
      }}
    />
  );
}
