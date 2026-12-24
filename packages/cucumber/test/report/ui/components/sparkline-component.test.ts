import { Window } from '../../page-window';
import { h } from 'preact';
import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { sparkline } from '../../../../src/report/ui/components/sparkline-markup';
import { Sparkline } from '../../../../src/report/ui/components/Sparkline';

/** Markup as a browser builds it: two writings of one tree, `<path/>` or `<path></path>`, read the same. */
function parsed(markup: string): string {
  const window = new Window();
  window.document.body.innerHTML = markup;
  return window.document.body.innerHTML;
}

describe('the small curve as a component', () => {
  it('draws the curve the page drew, point for point', () => {
    for (const values of [
      [0, 50, 100],
      [40, 40],
      [12.345, 7.1, 99.99, 3],
    ]) {
      expect(parsed(render(h(Sparkline, { values })))).toBe(parsed(sparkline(values)));
      expect(parsed(render(h(Sparkline, { values, width: 120, height: 24 })))).toBe(parsed(sparkline(values, 120, 24)));
    }
  });

  it('draws the joins as the page drew them, each saying why and naming its field', () => {
    const marks = [
      { index: 1, label: 'front & back <join>', shownAt: 'trend.marks.0.label' },
      { index: 2, label: 'billing joins' },
      { index: 9, label: 'beyond the curve' },
    ];
    expect(parsed(render(h(Sparkline, { values: [0, 50, 100], marks })))).toBe(parsed(sparkline([0, 50, 100], undefined, undefined, marks)));
  });

  it('draws nothing from a single point', () => {
    expect(render(h(Sparkline, { values: [40] }))).toBe('');
  });
});
