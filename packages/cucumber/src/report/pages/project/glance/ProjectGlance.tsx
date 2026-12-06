import { GlanceGauge } from '../../shared/glance/GlanceGauge';
import type { GlanceView } from '../project-home-view';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';

/** What the project's last run left, in one sentence, and the gauges in small; before a first run, that there was none. */
export function ProjectGlance({ glance, hidden }: { readonly glance: GlanceView; readonly hidden: boolean }) {
  const { translate } = usePageContext();
  if (glance.kind === 'none')
    return (
      <section class="glance" id="glance" hidden={hidden}>
        <p class="glance-run" {...shownAt('glance.said')}>
          {translate(glance.said)}
        </p>
      </section>
    );
  const sentence = glance.executions === null ? translate(glance.sentence) : `${translate(glance.sentence)} ${translate(glance.executions)}`;
  return (
    <section class="glance" id="glance" hidden={hidden}>
      <p class="glance-run" {...shownAt(glance.executions === null ? 'glance.sentence' : 'glance.sentence glance.executions')}>
        {glance.failed === null && glance.grown === null ? sentence : `${sentence} `}
        {glance.failed !== null && (
          <span class="glance-failed" {...shownAt('glance.failed')}>
            {translate(glance.failed)}
          </span>
        )}
        {glance.failed !== null && glance.grown !== null && ' '}
        {glance.grown !== null && (
          <span class="glance-grown" {...shownAt('glance.grown')}>
            {translate(glance.grown)}
          </span>
        )}
      </p>
      {glance.partial !== null && (
        <p class="glance-partial" {...shownAt('glance.partial.said')}>
          {`${translate(glance.partial.said)} · `}
          <a href={glance.partial.href} {...shownAt('glance.partial.open')}>
            {translate(glance.partial.open)}
          </a>
        </p>
      )}
      {glance.gauges.length > 0 && (
        <div class="gauges">
          {glance.gauges.map((gauge, index) => (
            <GlanceGauge gauge={gauge} path={`glance.gauges.${index}`} />
          ))}
        </div>
      )}
    </section>
  );
}
