import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../ui/text/shown';
import { failuresScreenOf, type FailureRow, type FailuresScreen as FailuresView } from './failures-view';

/** The failing scenarios of the run, by domain: where the tile of a last run that failed on one stack leads. */
export function FailuresScreen({ view: model }: { readonly view: ReportModel }) {
  const screen = useMemo(() => failuresScreenOf(model), [model]);
  const head = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shownOn = head.current?.parentElement;
    if (shownOn) Object.assign(shownOn, { shownView: screen });
  });
  return (
    <>
      <div class="view-head" ref={head}>
        {screen !== null && <FailuresHead screen={screen} />}
      </div>
      {screen?.groups.map((group, index) => (
        <FailuresGroup domain={group.domain} rows={group.rows} path={`groups.${index}`} />
      ))}
    </>
  );
}

function FailuresHead({ screen }: { readonly screen: FailuresView }) {
  const { translate } = usePageContext();
  return (
    <div>
      <h2 class="view-title" {...shownAt('title')}>
        {translate(screen.title)}
      </h2>
      <p class="view-lede" {...shownAt('lede')}>
        {translate(screen.lede)}
      </p>
    </div>
  );
}

function FailuresGroup({ domain, rows, path }: { readonly domain: FailuresView['groups'][number]['domain']; readonly rows: readonly FailureRow[]; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <section class="fail-group">
      <h3 class="fail-domain" {...shownAt(`${path}.domain`)}>
        {typeof domain === 'string' ? domain : translate(domain)}
      </h3>
      {rows.map((row, index) => (
        <FailureLine row={row} path={`${path}.rows.${index}`} />
      ))}
    </section>
  );
}

function FailureLine({ row, path }: { readonly row: FailureRow; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="fail-row">
      <div class="fail-name" {...shownAt(`${path}.name`)}>
        {row.name}
      </div>
      <div class="fail-place" {...shownAt(`${path}.place`)}>
        {row.place}
      </div>
      {row.step !== null && (
        <div class="fail-step" {...shownAt(`${path}.step`)}>
          {typeof row.step === 'string' ? row.step : translate(row.step)}
        </div>
      )}
      {row.status !== null && (
        <div class="fail-status" {...shownAt(`${path}.status`)}>
          {translate(row.status)}
        </div>
      )}
      {row.message !== null && (
        <div class="fail-message" {...shownAt(`${path}.message`)}>
          {row.message}
        </div>
      )}
      <a class="fail-open" href={row.href} {...shownAt(`${path}.open`)}>
        {translate(row.open)}
      </a>
    </div>
  );
}
