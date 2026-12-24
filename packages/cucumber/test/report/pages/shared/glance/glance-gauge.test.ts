import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { Window } from '../../../page-window';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import { GlanceGauge } from '../../../../../src/report/pages/shared/glance/GlanceGauge';
import type { GlanceGauge as GlanceGaugeView } from '../../../../../src/report/pages/shared/glance/glance-gauge-view';
import { renderScreen } from '../../../../../src/report/shell/start/render-screen';
import { pageContextOf } from '../../../../../src/report/shell/start/page-context';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);

function drawn(gauge: GlanceGaugeView, path = 'glance.gauges.0'): Element {
  const window = new Window();
  window.document.body.innerHTML = renderScreen(({ view }: { readonly view: GlanceGaugeView }) => h(GlanceGauge, { gauge: view, path }), gauge, context);
  return window.document.body.firstElementChild as unknown as Element;
}

const plain: GlanceGaugeView = {
  key: 'rights',
  label: { key: 'home.stat.rights' },
  percent: 33,
  fraction: null,
  tier: 'low',
  opensHistory: false,
  trend: null,
};

describe('a gauge of a home', () => {
  it('says its measure, its percent and its bar, each naming its field', () => {
    const gauge = drawn(plain);

    expect(gauge.outerHTML).toBe(
      '<div class="gauge"><span class="gauge-l" data-shown="glance.gauges.0.label">Rights tested</span><span class="gauge-n" data-shown="glance.gauges.0.percent">33%</span><span class="meter"><span class="meter-fill t-low" style="width:33%"></span></span></div>',
    );
  });

  it('opens the history of its measure when the history keeps it, as a button the keyboard reaches', () => {
    const gauge = drawn({ ...plain, key: 'cases', opensHistory: true });

    expect([gauge.getAttribute('data-metric'), gauge.getAttribute('role'), gauge.getAttribute('tabindex')]).toEqual(['cases', 'button', '0']);
    expect(gauge.outerHTML.startsWith('<div class="gauge" data-metric="cases" role="button" tabindex="0">')).toBe(true);
  });

  it('writes its fraction after its percent, and its curve and move after its bar, a fall in amber', () => {
    const gauge = drawn({
      ...plain,
      fraction: '9/20',
      trend: {
        values: [50, 49],
        marks: [{ index: 1, label: { key: 'splash.trend.join', params: { count: 1, names: 'billing' } } }],
        said: { key: 'splash.trend.change', params: { count: 1, points: 1, sign: '−' } },
        down: true,
      },
    });

    expect(Array.from(gauge.children).map((child) => child.getAttribute('class'))).toEqual(['gauge-l', 'gauge-n', 'gauge-f', 'meter', 'spark', 'trend down']);
    expect(gauge.querySelector('.gauge-f')?.outerHTML).toBe('<span class="gauge-f" data-shown="glance.gauges.0.fraction">9/20</span>');
    expect(gauge.querySelector('.trend')?.outerHTML).toBe('<span class="trend down" data-shown="glance.gauges.0.trend.said">−1 pt in 2 weeks</span>');
    expect(gauge.querySelector('title')?.outerHTML).toBe('<title data-shown="glance.gauges.0.trend.marks.0.label">billing joins the curve</title>');
  });

  it('draws no curve from a single point, its move still said', () => {
    const gauge = drawn({ ...plain, trend: { values: [50], marks: [], said: { key: 'splash.trend.flat' }, down: false } });

    expect(gauge.querySelector('svg')).toBeNull();
    expect(gauge.querySelector('.trend')?.className).toBe('trend');
  });
});
