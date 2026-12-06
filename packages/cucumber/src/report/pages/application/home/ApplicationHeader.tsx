import type { ApplicationHomeHeader, ApplicationHomeView } from './application-home-view';
import { GlanceGauge } from '../../shared/glance/GlanceGauge';
import { usePageContext } from '../../../shell/start/page-context';
import { ProjectMark } from '../../../ui/components/ProjectMark';
import { shownAt } from '../../../ui/text/shown';
import type { ViewText } from '../../../../support/view-text';

/** The button that opens the History panel, its curve drawn beside its words. */
function HistoryOpener({ label, path }: { readonly label: ViewText; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <button class="history-open" id="historyOpen" type="button" {...shownAt(path)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2 13.5h12" />
        <path d="M3 11l3-4 3 2.5 4-6" />
      </svg>
      {translate(label)}
    </button>
  );
}

/** The application's marks and name; the History panel and the arrangement of its services one click away. */
export function ApplicationHeader({
  header,
  manageable,
  onManage,
}: {
  readonly header: ApplicationHomeHeader;
  readonly manageable: boolean;
  readonly onManage: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <header class="desk-head">
      <span class="marks">
        {header.marks.map((mark, index) => (
          <ProjectMark mark={mark} path={`header.marks.${index}.letters`} />
        ))}
      </span>
      <div class="desk-title">
        <span class="desk-kind" {...shownAt('header.kind')}>
          {translate(header.kind)}
        </span>
        <h1 {...shownAt('header.name')}>{header.name}</h1>
      </div>
      {header.history === null ? null : <HistoryOpener label={header.history} path="header.history" />}
      <button class="history-open" id="manageApplication" type="button" hidden={!manageable} {...shownAt('header.manage')} onClick={onManage}>
        {translate(header.manage)}
      </button>
    </header>
  );
}

/** What the application adds up to: its gauges, its scenarios, how they add up. */
export function ApplicationGauges({ view }: { readonly view: ApplicationHomeView }) {
  const { translate } = usePageContext();
  const { scenarios } = view;
  const opens = scenarios.opensHistory ? { 'data-metric': 'scenarios', role: 'button' as const, tabindex: 0 } : {};
  return (
    <>
      <div class="gauges" id="applicationGauges">
        {view.gauges.map((gauge, index) => (
          <GlanceGauge gauge={gauge} path={`gauges.${index}`} />
        ))}
        <div class="gauge" {...opens}>
          <span class="gauge-l" {...shownAt('scenarios.label')}>
            {translate(scenarios.label)}
          </span>
          <span class="gauge-n" {...shownAt('scenarios.count')}>
            {scenarios.count}
          </span>
          <span class="gauge-f" {...shownAt('scenarios.across')}>
            {translate(scenarios.across)}
          </span>
          {scenarios.grown === null ? null : (
            <span class="glance-grown" {...shownAt('scenarios.grown')}>
              {translate(scenarios.grown)}
            </span>
          )}
        </div>
      </div>
      <p class="app-note" {...shownAt('note')}>
        {translate(view.note)}
      </p>
    </>
  );
}
