import { usePageContext } from '../../../shell/start/page-context';
import { Gauge } from '../../../ui/components/Gauge';
import { shownAt } from '../../../ui/text/shown';
import { Sparkline } from '../../../ui/components/Sparkline';
import type { GlanceGauge as GlanceGaugeView, GlanceTrend } from './glance-gauge-view';

/** A gauge of a home: its measure, its percent and fraction, its bar, its recent curve; clicked, it opens its history. */
export function GlanceGauge({ gauge, path }: { readonly gauge: GlanceGaugeView; readonly path: string }) {
  const { translate } = usePageContext();
  const opensHistory = gauge.opensHistory ? { 'data-metric': gauge.key, role: 'button' as const, tabindex: 0 } : {};
  return (
    <div class="gauge" {...opensHistory}>
      <span class="gauge-l" {...shownAt(`${path}.label`)}>
        {translate(gauge.label)}
      </span>
      <span class="gauge-n" {...shownAt(`${path}.percent`)}>{translate({ key: 'percent.shown', params: { percent: gauge.percent } })}</span>
      {gauge.fraction !== null && (
        <span class="gauge-f" {...shownAt(`${path}.fraction`)}>
          {gauge.fraction}
        </span>
      )}
      <Gauge percent={gauge.percent} tier={gauge.tier} />
      {gauge.trend !== null && <Trend trend={gauge.trend} path={`${path}.trend`} />}
    </div>
  );
}

function Trend({ trend, path }: { readonly trend: GlanceTrend; readonly path: string }) {
  const { translate } = usePageContext();
  const marks = trend.marks.map((mark, at) => ({ index: mark.index, label: translate(mark.label), shownAt: `${path}.marks.${at}.label` }));
  return (
    <>
      <Sparkline values={trend.values} marks={marks} />
      <span class={`trend${trend.down ? ' down' : ''}`} {...shownAt(`${path}.said`)}>
        {translate(trend.said)}
      </span>
    </>
  );
}
