import { Window } from '../../../page-window';
import { h } from 'preact';
import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { HistoryChartDrawing } from '../../../../../src/report/pages/shared/history/HistoryChart';
import { chartFrameOf } from '../../../../../src/report/pages/shared/history/history-chart-geometry';
import type { HistoryDrawing } from '../../../../../src/report/pages/shared/history/history-chart-view';

const DAY = 86_400_000;
const at = (day: number) => new Date(Date.UTC(2026, 9, 1) + day * DAY).toISOString();
const drawing: HistoryDrawing = {
  lines: [
    {
      kind: 'own',
      name: 'main',
      entries: [0, 30].map((day, index) => ({ point: { at: at(day), commit: null, branch: null, values: {}, domains: {} }, value: 40 + index * 10 })),
    },
  ],
  dense: false,
  scale: {
    low: 40,
    high: 50,
    step: 5,
    levels: [
      { value: 40, label: '40%' },
      { value: 50, label: '50%' },
    ],
  },
  axis: { first: Date.parse(at(0)), last: Date.parse(at(30)), span: 30 * DAY, ticks: [at(0), at(10), at(20), at(30)] },
  ticks: [0, 10, 20, 30].map((day) => ({ at: at(day), date: `day ${day}` })),
  releases: [],
  joinMarks: [{ index: 0, number: '1', service: 'stock', at: at(29) }],
  selection: null,
};

function drawn(lit: number | null): Document {
  const window = new Window();
  const markup = render(h(HistoryChartDrawing, { drawing, frame: chartFrameOf(drawing, 960), lit, onPoint: () => undefined, onPointLeft: () => undefined }));
  window.document.body.innerHTML = `<svg>${markup}</svg>`;
  return window.document as unknown as Document;
}

describe('the curves of the History panel', () => {
  it('writes the first date from its start, the last up to its end, the others centred', () => {
    expect(Array.from(drawn(null).querySelectorAll('text.axis[data-shown*="ticks"]')).map((text) => text.getAttribute('text-anchor'))).toEqual([
      'start',
      'middle',
      'middle',
      'end',
    ]);
  });

  it('writes the name of a service joining near the right edge leftward, and lights its line when its entry is pointed at', () => {
    expect(drawn(null).querySelector('.join-name')?.getAttribute('text-anchor')).toBe('end');
    expect(drawn(null).querySelector('g.join-mark')?.getAttribute('class')).toBe('join-mark');
    expect(drawn(0).querySelector('g.join-mark')?.getAttribute('class')).toBe('join-mark on');
  });
});
