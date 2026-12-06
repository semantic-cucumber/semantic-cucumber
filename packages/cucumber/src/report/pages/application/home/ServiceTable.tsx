import type { ApplicationServiceLine, ApplicationServices } from './application-home-view';
import { usePageContext } from '../../../shell/start/page-context';
import { ProjectMark } from '../../../ui/components/ProjectMark';
import { shownAt } from '../../../ui/text/shown';
import { Sparkline } from '../../../ui/components/Sparkline';
import { SaidSentence } from '../../server-home/SaidSentence';

/** The application's services, the most worrying first: the order says what moves. */
export function ServiceTable({ services }: { readonly services: ApplicationServices }) {
  const { translate } = usePageContext();
  const { columns } = services;
  return (
    <section class="app-section" id="services">
      <div class="app-section-head">
        <h2 {...shownAt('services.title')}>{translate(services.title)}</h2>
        <span {...shownAt('services.note')}>{translate(services.note)}</span>
      </div>
      <div class="svc-table">
        <div class="svc svc-h">
          <span></span>
          <span {...shownAt('services.columns.service')}>{translate(columns.service)}</span>
          <span {...shownAt('services.columns.cases')}>{translate(columns.cases)}</span>
          <span {...shownAt('services.columns.routes')}>{translate(columns.routes)}</span>
          <span {...shownAt('services.columns.quality')}>{translate(columns.quality)}</span>
          <span {...shownAt('services.columns.trend')}>{translate(columns.trend)}</span>
          <span></span>
        </div>
        {services.rows.map((row, index) => (
          <ServiceRow row={row} path={`services.rows.${index}`} />
        ))}
      </div>
    </section>
  );
}

function ServiceRow({ row, path }: { readonly row: ApplicationServiceLine; readonly path: string }) {
  const { translate } = usePageContext();
  const tone = row.tone === 'plain' ? '' : ` ${row.tone}`;
  const body = (
    <>
      <ProjectMark mark={row.mark} path={`${path}.mark.letters`} />
      <span class="svc-name" {...shownAt(`${path}.name`)}>
        {row.name}
        <small {...shownAt(`${path}.said`)}>
          <SaidSentence sentence={row.said} />
        </small>
        {row.branch === null ? null : <small {...shownAt(`${path}.branch`)}>{translate(row.branch)}</small>}
        {row.copies === null ? null : <small {...shownAt(`${path}.copies`)}>{translate(row.copies)}</small>}
      </span>
      {row.meters.map((meter, meterIndex) =>
        meter === null ? (
          <span class="svc-m none">—</span>
        ) : (
          <span class="svc-m">
            <b {...shownAt(`${path}.meters.${meterIndex}.percent`)}>{translate({ key: 'percent.shown', params: { percent: meter.percent } })}</b>
            <span class="meter">
              <span class={`meter-fill${meter.tier === 'plain' ? '' : ` t-${meter.tier}`}`} style={`width:${meter.percent}%`}></span>
            </span>
          </span>
        ),
      )}
      {row.trend !== undefined ? <Sparkline values={row.trend} width={120} height={24} /> : <span></span>}
      <span class="svc-go" aria-hidden="true">
        →
      </span>
    </>
  );
  return row.href === null ? (
    <div class={`svc${tone}`}>{body}</div>
  ) : (
    <a class={`svc${tone}`} href={row.href}>
      {body}
    </a>
  );
}
