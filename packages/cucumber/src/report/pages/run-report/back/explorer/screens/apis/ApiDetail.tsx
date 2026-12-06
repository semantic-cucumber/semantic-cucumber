import { usePageContext } from '../../../../../../shell/start/page-context';
import { markupTranslatorOf } from '../../../../../../shell/translation/markup-translation';
import type { ApiDetailShown, ApiItemShown } from './api-view';
import { PayloadSamples } from '../scenario/payload/PayloadSamples';
import { shownAt } from '../../../../../../ui/text/shown';

type Detail = Exclude<ApiDetailShown, { readonly empty: unknown }>;

/** The endpoint chosen: what it is, and each mock of it with the value the run answered, grouped by answer. */
export function ApiDetail({
  detail,
  onCompare,
}: {
  readonly detail: ApiDetailShown;
  readonly onCompare: (items: readonly ApiItemShown[], base: number) => void;
}) {
  const { translate } = usePageContext();
  if ('empty' in detail)
    return (
      <div class="api-detail" id="apiDetail">
        <div class="uc-empty" {...shownAt('detail.empty')}>
          {translate(detail.empty)}
        </div>
      </div>
    );
  return (
    <div class="api-detail" id="apiDetail">
      <ApiHead detail={detail} />
      {detail.noMock ? (
        <div class="uc-empty" {...shownAt('detail.noMock')}>
          {translate(detail.noMock)}
        </div>
      ) : (
        detail.items.map((item, index) => <ApiMock item={item} index={index} onCompare={() => onCompare(detail.items, index)} />)
      )}
    </div>
  );
}

function ApiHead({ detail }: { readonly detail: Detail }) {
  const { translate } = usePageContext();
  return (
    <div class="api-d-h">
      <p class="eyebrow" {...shownAt('detail.nature')}>
        {translate(detail.nature)}
      </p>
      <h3 class="api-d-op" {...shownAt('detail.operation')}>
        {detail.operation}
      </h3>
      {detail.route && (
        <div class="api-d-route" {...shownAt('detail.route.method detail.route.path')}>
          <b>{detail.route.method}</b>
          {` ${detail.route.path}`}
        </div>
      )}
      {detail.description && (
        <p class="api-d-desc" {...shownAt('detail.description')}>
          {detail.description}
        </p>
      )}
    </div>
  );
}

function ApiMock({ item, index, onCompare }: { readonly item: ApiItemShown; readonly index: number; readonly onCompare: () => void }) {
  const { translate, translateKey, locale } = usePageContext();
  const path = `detail.items.${index}`;
  return (
    <div class="api-it">
      <div class="api-it-h">
        <div class="api-it-title" {...shownAt(`${path}.title`)}>
          {item.title}
        </div>
        {item.compare && (
          <button type="button" class="api-cmp-btn" data-i={String(index)} {...shownAt(`${path}.compare`)} onClick={onCompare}>
            {translate(item.compare)}
          </button>
        )}
      </div>
      {'samples' in item.response ? (
        <PayloadSamples view={item.response.samples} path={`${path}.response.samples`} />
      ) : (
        <div class={`uc-empty api-it-${item.response.evidence}`} {...shownAt(`${path}.response.said`)}>
          {translate(item.response.said)}
        </div>
      )}
      <div class="api-it-ctx" {...shownAt(`${path}.context`)} dangerouslySetInnerHTML={{ __html: markupTranslatorOf(translateKey, locale)(item.context) }} />
    </div>
  );
}
