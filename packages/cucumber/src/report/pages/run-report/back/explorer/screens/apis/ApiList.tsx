import { usePageContext } from '../../../../../../shell/start/page-context';
import type { ApiEndpointShown, ApiListShown } from './api-view';
import { FamilyIcon } from '../../../../../../ui/components/FamilyIcon';
import { shownAt } from '../../../../../../ui/text/shown';

/** The endpoints of the mode, system by system; under a backend, each system titled and its endpoints set in. */
export function ApiList({ list, onChoose }: { readonly list: ApiListShown; readonly onChoose: (key: string) => void }) {
  const { translate } = usePageContext();
  if ('empty' in list)
    return (
      <aside class="api-list" id="apiList">
        <div class="uc-empty" style="padding:.6rem" {...shownAt('list.empty')}>
          {translate(list.empty)}
        </div>
      </aside>
    );
  return (
    <aside class="api-list" id="apiList">
      {list.nodes.map((node, index) => {
        const path = `list.nodes.${index}`;
        const marks = node.underBackend
          ? shownAt(`${path}.title`)
          : shownAt(`${path}.title`, ...node.systems.map((_system, rank) => `${path}.systems.${rank}.view`));
        return (
          <>
            <div class="api-sys-h" {...marks}>
              <FamilyIcon family={node.family} />
              {/* A model frozen without the system's title wrote it « undefined », kept as the page wrote it. */}
              {String(node.title)}
            </div>
            {node.systems.map((system, rank) => (
              <>
                {node.underBackend && (
                  <div class="api-view-h" {...shownAt(`${path}.systems.${rank}.view`)}>
                    {system.view}
                  </div>
                )}
                {system.endpoints.map((endpoint, at) => (
                  <ApiEndpoint endpoint={endpoint} underBackend={node.underBackend} path={`${path}.systems.${rank}.endpoints.${at}`} onChoose={onChoose} />
                ))}
              </>
            ))}
          </>
        );
      })}
    </aside>
  );
}

function ApiEndpoint({
  endpoint,
  underBackend,
  path,
  onChoose,
}: {
  readonly endpoint: ApiEndpointShown;
  readonly underBackend: boolean;
  readonly path: string;
  readonly onChoose: (key: string) => void;
}) {
  const { translate } = usePageContext();
  return (
    <div
      class={`api-ep${underBackend ? ' api-ep-sub' : ''}${endpoint.chosen ? ' on' : ''}`}
      data-key={encodeURIComponent(endpoint.key)}
      onClick={() => onChoose(endpoint.key)}
    >
      <div class="api-ep-op" {...shownAt(`${path}.operation`)}>
        {endpoint.operation}
      </div>
      {endpoint.route && (
        <div class="api-ep-route" {...shownAt(`${path}.route.method ${path}.route.path`)}>
          <span class="m">{endpoint.route.method}</span>
          {` ${endpoint.route.path}`}
        </div>
      )}
      <div class="api-ep-n" {...shownAt(`${path}.counts`)}>
        {translate(endpoint.counts)}
      </div>
    </div>
  );
}
