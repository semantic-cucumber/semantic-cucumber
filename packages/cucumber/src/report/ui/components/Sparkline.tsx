import { shownAt } from '../text/shown';

export interface SparklineJoin {
  readonly index: number;
  readonly label: string;
  readonly shownAt?: string;
}

const MARGIN = 2;

function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * A small curve, its values stretched to fill the height: it shows the direction, the exact values being written
 * beside it. A flat series sits in the middle rather than on an edge.
 */
export function Sparkline({
  values,
  width = 200,
  height = 26,
  marks = [],
}: {
  readonly values: readonly number[];
  readonly width?: number;
  readonly height?: number;
  readonly marks?: readonly SparklineJoin[];
}) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const y = (value: number): number => (high === low ? height / 2 : MARGIN + ((high - value) / (high - low)) * (height - 2 * MARGIN));
  const points = values.map((value, index) => [(index / (values.length - 1)) * width, y(value)] as const);
  const line = points.map(([x, top], index) => `${index === 0 ? 'M' : 'L'}${rounded(x)},${rounded(top)}`).join(' ');
  const [lastX, lastY] = points.at(-1)!;
  return (
    <svg class="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path class="spark-area" d={`${line} L${width},${height} L0,${height} Z`} />
      {marks
        .filter((mark) => points[mark.index] !== undefined)
        .map((mark) => {
          const x = rounded(points[mark.index]![0]);
          // The drawn line is a pixel wide: a wider transparent one beside it is what the hand finds, and it says why.
          return (
            <>
              <line class="spark-join" x1={x} y1="0" x2={x} y2={height} />
              <line class="spark-join-hit" x1={x} y1="0" x2={x} y2={height}>
                <title {...(mark.shownAt === undefined ? {} : shownAt(mark.shownAt))}>{mark.label}</title>
              </line>
            </>
          );
        })}
      <path class="spark-line" d={line} />
      <circle cx={rounded(lastX)} cy={rounded(lastY)} r="2.2" />
    </svg>
  );
}
