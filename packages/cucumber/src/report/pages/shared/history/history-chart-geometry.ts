import type { HistoryDrawing } from './history-chart-view';

export const CHART_HEIGHT = 280;
const CHART_MARGIN = { left: 46, right: 14, top: 18, bottom: 26 } as const;
const UNMEASURED_WIDTH = 992;
const NARROWEST = 320;
const TIP_WIDTH = 250;

/** Where the curve is drawn: the size of the chart and the scale of its time axis, which a drag reads back. */
export interface ChartFrame {
  readonly first: number;
  readonly span: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly top: number;
  readonly bottom: number;
  readonly height: number;
}

/** The chart is sized to the width of its frame, so that the text of its axes keeps its shape. */
export function chartWidthOf(frameWidth: number): number {
  return Math.max(NARROWEST, (frameWidth || UNMEASURED_WIDTH) - 32);
}

export function chartFrameOf(drawing: HistoryDrawing, width: number): ChartFrame {
  return { first: drawing.axis.first, span: drawing.axis.span, ...CHART_MARGIN, width, height: CHART_HEIGHT };
}

export function xOf(frame: ChartFrame, at: string): number {
  return frame.left + ((Date.parse(at) - frame.first) / frame.span) * (frame.width - frame.left - frame.right);
}

export function yOf(frame: ChartFrame, drawing: HistoryDrawing, value: number): number {
  const { low, high } = drawing.scale;
  return frame.top + (1 - (value - low) / (high - low || 1)) * (frame.height - frame.top - frame.bottom);
}

/** A join's number and name at the top of its line, placed on the next row down when the previous one is too close. */
export interface PlacedJoinMark {
  readonly index: number;
  readonly number: string;
  readonly service: string;
  readonly drawnAt: string;
  readonly y: number;
  readonly nameX: string;
  readonly leftward: boolean;
}

export function placedJoinMarksOf(frame: ChartFrame, drawing: HistoryDrawing): PlacedJoinMark[] {
  const rows: number[] = [];
  const rightEdge = frame.width - frame.right;
  return drawing.joinMarks.map((mark) => {
    const where = xOf(frame, mark.at);
    const width = 14 + mark.service.length * 6.2;
    const leftward = where + width > rightEdge;
    const from = leftward ? where - width : where - 8;
    const to = leftward ? where + 8 : where + width;
    let row = 0;
    while (rows[row] !== undefined && rows[row]! > from - 6) row++;
    rows[row] = to;
    return {
      index: mark.index,
      number: mark.number,
      service: mark.service,
      drawnAt: where.toFixed(1),
      y: frame.top + 2 + row * 17,
      nameX: (leftward ? where - 11 : where + 11).toFixed(1),
      leftward,
    };
  });
}

/** The instant under the hand, along the time axis, the chart possibly drawn narrower or wider than its frame. */
export function timeAtOf(frame: ChartFrame, box: { readonly left: number; readonly width: number }, clientX: number): number {
  const scale = box.width ? frame.width / box.width : 1;
  const along = (clientX - box.left) * scale;
  return frame.first + Math.max(0, Math.min(1, (along - frame.left) / (frame.width - frame.left - frame.right))) * frame.span;
}

export function viewXOf(frame: ChartFrame, box: { readonly left: number; readonly width: number }, clientX: number): number {
  return (clientX - box.left) * (box.width ? frame.width / box.width : 1);
}

/** The tip beside a point, kept within the chart. */
export function tipPlaceOf(width: number, cx: string, cy: string): { readonly left: string; readonly top: string } {
  return { left: `${Math.min(+cx + 18, width - TIP_WIDTH)}px`, top: `${Math.max(0, +cy - 64)}px` };
}

/** A domain's small curve: its line and the area under it, without a last point. */
export function domainSparkPathsOf(values: readonly number[], width: number, height: number): { readonly line: string; readonly area: string } | null {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const y = (value: number): number => (high === low ? height / 2 : 2 + ((high - value) / (high - low)) * (height - 4));
  const line = values.map((value, index) => `${index === 0 ? 'M' : 'L'}${((index / (values.length - 1)) * width).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  return { line, area: `${line} L${width},${height} L0,${height} Z` };
}
