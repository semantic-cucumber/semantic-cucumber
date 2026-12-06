import { escapeHtml } from '../../../support/html-escape';


/** Where what the curve sums changed, at the index of a value, and why. */
export interface SparklineMark {
  readonly index: number;
  readonly label: string;
  /** Where a view holds the label, for the page's guard. */
  readonly shownAt?: string;
}

/**
 * A small curve drawn in SVG, its values stretched to fill the height: what it shows is the direction, the exact
 * values being written beside it. A flat series sits in the middle rather than on an edge.
 */
export function sparkline(values: readonly number[], width = 200, height = 26, marks: readonly SparklineMark[] = []): string {
  if (values.length < 2) return '';
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = 2;
  const y = (value: number): number => (high === low ? height / 2 : margin + ((high - value) / (high - low)) * (height - 2 * margin));
  const points = values.map((value, index) => [(index / (values.length - 1)) * width, y(value)] as const);
  const line = points.map(([x, top], index) => `${index === 0 ? 'M' : 'L'}${round(x)},${round(top)}`).join(' ');
  const [lastX, lastY] = points.at(-1)!;
  const verticals = marks
    .filter((mark) => points[mark.index] !== undefined)
    .map((mark) => {
      const x = round(points[mark.index]![0]);
      // The drawn line is a pixel wide: a wider transparent one beside it is what the hand finds, and it says why.
      return `<line class="spark-join" x1="${x}" y1="0" x2="${x}" y2="${height}"/><line class="spark-join-hit" x1="${x}" y1="0" x2="${x}" y2="${height}"><title${mark.shownAt === undefined ? '' : ` data-shown="${mark.shownAt}"`}>${escapeHtml(mark.label)}</title></line>`;
    })
    .join('');
  return (
    `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path class="spark-area" d="${line} L${width},${height} L0,${height} Z"/>${verticals}<path class="spark-line" d="${line}"/>` +
    `<circle cx="${round(lastX)}" cy="${round(lastY)}" r="2.2"/></svg>`
  );
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
