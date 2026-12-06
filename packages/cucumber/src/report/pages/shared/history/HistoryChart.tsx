import type { ChartLine, HistoryDrawing } from './history-chart-view';
import { placedJoinMarksOf, xOf, yOf, type ChartFrame } from './history-chart-geometry';

/** A point of a curve the hand is on: its line, its rank, where it is drawn. */
export interface PointUnderHand {
  readonly line: ChartLine;
  readonly index: number;
  readonly cx: string;
  readonly cy: string;
}

/**
 * The curves of the History panel in SVG: the range chosen, the scale, the dates, the releases, the services joining,
 * each line and its points. `lit` is the join whose line the reader points at in the list under the chart.
 */
export function HistoryChartDrawing({
  drawing,
  frame,
  lit,
  onPoint,
  onPointLeft,
}: {
  readonly drawing: HistoryDrawing;
  readonly frame: ChartFrame;
  readonly lit: number | null;
  readonly onPoint: (point: PointUnderHand) => void;
  readonly onPointLeft: () => void;
}) {
  const x = (at: string) => xOf(frame, at);
  const y = (value: number) => yOf(frame, drawing, value);
  const { top, bottom, height, width, left, right } = frame;
  return (
    <>
      {drawing.selection !== null && <Selection from={x(drawing.selection.from)} to={x(drawing.selection.to)} frame={frame} />}
      {drawing.scale.levels.map((level, index) => (
        <>
          <line class="grid" x1={left} x2={width - right} y1={y(level.value).toFixed(1)} y2={y(level.value).toFixed(1)} />
          <text class="axis" x={left - 8} y={(y(level.value) + 4).toFixed(1)} text-anchor="end" data-shown={`chart.drawing.scale.levels.${index}.label`}>
            {level.label}
          </text>
        </>
      ))}
      {drawing.ticks.map((tick, index) => (
        <text
          class="axis"
          x={x(tick.at).toFixed(1)}
          y={height - 6}
          text-anchor={index === 0 ? 'start' : index === drawing.ticks.length - 1 ? 'end' : 'middle'}
          data-shown={`chart.drawing.ticks.${index}.date`}
        >
          {tick.date}
        </text>
      ))}
      {drawing.releases.map((release, index) => {
        const where = x(release.at).toFixed(1);
        return (
          <>
            <line class="tag" x1={where} x2={where} y1={top} y2={height - bottom} />
            <text class="tag-l" x={+where + 4} y={top + 10} data-shown={`chart.drawing.releases.${index}.name`}>
              {release.name}
            </text>
          </>
        );
      })}
      {placedJoinMarksOf(frame, drawing).map((mark, shownIndex) => (
        <g class={`join-mark${lit === mark.index ? ' on' : ''}`} data-join={mark.index}>
          <line class="join" x1={mark.drawnAt} x2={mark.drawnAt} y1={mark.y + 7} y2={height - bottom} />
          <circle class="join-b" cx={mark.drawnAt} cy={mark.y} r="7" />
          <text class="join-n" x={mark.drawnAt} y={mark.y + 3.5} text-anchor="middle" data-shown={`chart.drawing.joinMarks.${shownIndex}.number`}>
            {mark.number}
          </text>
          <text
            class="join-name"
            x={mark.nameX}
            y={mark.y + 4}
            text-anchor={mark.leftward ? 'end' : 'start'}
            data-shown={`chart.drawing.joinMarks.${shownIndex}.service`}
          >
            {mark.service}
          </text>
        </g>
      ))}
      {drawing.lines.map((line) => (
        <path
          class={`curve ${line.kind}`}
          d={line.entries.map((entry, index) => `${index === 0 ? 'M' : 'L'}${x(entry.point.at).toFixed(1)},${y(entry.value).toFixed(1)}`).join(' ')}
        />
      ))}
      {drawing.lines.map((line) =>
        line.entries.map((entry, index) => {
          const cx = x(entry.point.at).toFixed(1);
          const cy = y(entry.value).toFixed(1);
          return (
            <circle
              class={`dot ${line.kind}`}
              data-line={line.kind}
              data-index={index}
              cx={cx}
              cy={cy}
              r="3.2"
              onMouseEnter={() => onPoint({ line, index, cx, cy })}
              onMouseLeave={onPointLeft}
            />
          );
        }),
      )}
    </>
  );
}

function Selection({ from, to, frame }: { readonly from: number; readonly to: number; readonly frame: ChartFrame }) {
  const { top, bottom, height } = frame;
  return (
    <>
      <rect class="sel" x={from.toFixed(1)} y={top} width={(to - from).toFixed(1)} height={height - top - bottom} />
      <line class="sel-edge" x1={from.toFixed(1)} x2={from.toFixed(1)} y1={top} y2={height - bottom} />
      <line class="sel-edge" x1={to.toFixed(1)} x2={to.toFixed(1)} y1={top} y2={height - bottom} />
    </>
  );
}
