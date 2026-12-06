// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { followDrags } from '../../../../../src/report/pages/shared/history/chart-drag';
import type { ChartFrame } from '../../../../../src/report/pages/shared/history/history-chart-geometry';

const FRAME: ChartFrame = { first: 0, span: 1000, left: 0, right: 0, width: 100, top: 10, bottom: 20, height: 200 };

afterEach(() => {
  document.body.innerHTML = '';
});

function chart(frame: ChartFrame | null = FRAME): { svg: SVGSVGElement; ranges: [number, number][]; unbind: () => void } {
  document.body.innerHTML = '<svg id="chart"><circle class="dot"></circle></svg>';
  const svg = document.getElementById('chart') as unknown as SVGSVGElement;
  svg.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
  const ranges: [number, number][] = [];
  return {
    svg,
    ranges,
    unbind: followDrags(
      svg,
      () => frame,
      (from, to) => ranges.push([from, to]),
    ),
  };
}

const mouse = (target: EventTarget, type: string, clientX: number) => target.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, cancelable: true }));

describe('a range dragged across the curve', () => {
  it('follows the hand while it drags, then chooses the range it covered', () => {
    const { svg, ranges } = chart();

    mouse(svg, 'mousedown', 10);
    mouse(window, 'mousemove', 50);
    const dragged = svg.querySelector('.drag')!;

    expect([dragged.getAttribute('x'), dragged.getAttribute('width'), dragged.getAttribute('y'), dragged.getAttribute('height')]).toEqual([
      '10.0',
      '40.0',
      '10',
      '170',
    ]);
    mouse(window, 'mouseup', 50);
    expect(ranges).toEqual([[100, 500]]);
    expect(svg.querySelector('.drag')).toBeNull();
  });

  it('draws the range the same leftwards', () => {
    const { svg, ranges } = chart();

    mouse(svg, 'mousedown', 60);
    mouse(window, 'mousemove', 20);

    expect([svg.querySelector('.drag')!.getAttribute('x'), svg.querySelector('.drag')!.getAttribute('width')]).toEqual(['20.0', '40.0']);
    mouse(window, 'mouseup', 20);
    expect(ranges).toEqual([[600, 200]]);
  });

  it('chooses nothing for a gesture too short to be a drag', () => {
    const { svg, ranges } = chart();

    mouse(svg, 'mousedown', 10);
    mouse(window, 'mouseup', 15);

    expect(ranges).toEqual([]);
  });

  it('leaves a point of the curve to its own click, and a chart not drawn yet alone', () => {
    const drawn = chart();
    mouse(drawn.svg.querySelector('.dot')!, 'mousedown', 10);
    mouse(window, 'mouseup', 80);
    expect(drawn.ranges).toEqual([]);

    const empty = chart(null);
    mouse(empty.svg, 'mousedown', 10);
    mouse(window, 'mouseup', 80);
    expect(empty.ranges).toEqual([]);
  });

  it('follows nothing once unbound', () => {
    const { svg, ranges, unbind } = chart();

    unbind();
    mouse(svg, 'mousedown', 10);
    mouse(window, 'mouseup', 80);

    expect(ranges).toEqual([]);
  });
});
