// @vitest-environment happy-dom
import { h, options, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { JoinItem } from '../../../../../src/report/pages/shared/history/HistoryParts';

// Drawn in the gesture itself, as the page takes its screens over.
options.debounceRendering = (rendering) => rendering();

describe('an arrival listed under the curve', () => {
  it('lights while pointed at, then keeps an empty class, and lights its line on the chart', () => {
    const lit: [number, boolean][] = [];
    const container = document.createElement('ol');
    document.body.appendChild(container);
    render(
      h(JoinItem, { entry: { index: 2, number: '3', service: 'stock', date: 'Oct 2', detail: null }, index: 0, onLight: (join, on) => lit.push([join, on]) }),
      container,
    );
    const item = container.querySelector('li')!;

    expect(item.getAttribute('class')).toBeNull();
    item.dispatchEvent(new MouseEvent('mouseenter'));
    expect(item.getAttribute('class')).toBe('on');
    item.dispatchEvent(new MouseEvent('mouseleave'));
    expect(item.getAttribute('class')).toBe('');
    expect(lit).toEqual([
      [2, true],
      [2, false],
    ]);
    expect(item.textContent).toBe('3 stock · Oct 2');
  });
});
