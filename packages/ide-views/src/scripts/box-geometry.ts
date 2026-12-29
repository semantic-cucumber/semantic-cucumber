// Smaller, the cards no longer read: the Box overflows its frame and is scrolled instead.
const SMALLEST_SCALE = 0.75;

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
}

interface Classed {
  classList: { contains(name: string): boolean };
}

export interface BoxScale {
  scale: number;
  origin: string;
  marginRight: string;
  marginLeft: string;
}

// A transform leaves the layout at full width: without a negative margin the frame would scroll on past the shrunk Box.
export function boxScale(room: number, width: number): BoxScale {
  const scale = Math.max(SMALLEST_SCALE, Math.min(1, room / width));
  const shrunk = scale < 1;
  return { scale, origin: shrunk ? 'top left' : 'top center', marginRight: shrunk ? -width * (1 - scale) + 'px' : '', marginLeft: shrunk ? '0' : '' };
}

function faded(card: Classed): boolean {
  return card.classList.contains('notProduced') || card.classList.contains('absence') || card.classList.contains('undefined');
}

export function inputWireKind(card: Classed): string {
  return faded(card) ? 'faded' : 'in';
}

export function outputWireKind(card: Classed): string {
  if (card.classList.contains('failed')) return 'ko';
  if (faded(card)) return 'faded';
  return card.classList.contains('unchecked') ? 'unchecked' : 'out';
}

export function returnWireKind(label: Classed): string {
  return label.classList.contains('down') ? 'ko' : 'faded';
}

export function httpWireKind(http: Classed | null): string {
  return http !== null && http.classList.contains('unexpected') ? 'ko' : 'call';
}

export function horizontalCurve(x1: number, y1: number, x2: number, y2: number): string {
  const middle = (x1 + x2) / 2;
  return `M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`;
}

export function verticalCurve(x1: number, y1: number, x2: number, y2: number): string {
  const middle = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
}

const CORNER = 8;

const INNERMOST_LANE = { beyondOutputs: 16, belowBox: 22, beforeScenario: 34, belowCenter: 18 };
const LANE_GAPS = { across: 16, down: 26, entry: 14 };
const ENTRY_ABOVE_BOTTOM = 10;

export interface ReturnLane<Returned> {
  readonly returned: Returned;
  readonly path: string;
  readonly left: number;
  readonly top: number;
}

// What comes back from an output leaves its right side, goes round the outputs and under the Box, and enters the
// scenario on the left: the lowest output takes the innermost lane, so no such wire crosses another.
export function returnLanes<Returned extends { readonly from: Bounds }>(returns: readonly Returned[], box: { readonly lowest: number; readonly rightmost: number; readonly core: Bounds }): ReturnLane<Returned>[] {
  const { lowest, rightmost, core } = box;
  return [...returns]
    .sort((one, other) => other.from.centerY - one.from.centerY)
    .map((returned, rank) => {
      const right = rightmost + INNERMOST_LANE.beyondOutputs + rank * LANE_GAPS.across;
      const lane = lowest + INNERMOST_LANE.belowBox + rank * LANE_GAPS.down;
      const left = core.left - INNERMOST_LANE.beforeScenario - rank * LANE_GAPS.across;
      const entry = Math.min(core.bottom - ENTRY_ABOVE_BOTTOM, core.centerY + INNERMOST_LANE.belowCenter - rank * LANE_GAPS.entry);
      return { returned, path: lanePath(returned.from, { right, lane, left, entry, end: core.left }), left: (left + right) / 2, top: lane };
    });
}

function lanePath(from: Bounds, { right, lane, left, entry, end }: { right: number; lane: number; left: number; entry: number; end: number }): string {
  return [
    `M${from.right} ${from.centerY}`,
    `L${right - CORNER} ${from.centerY} Q${right} ${from.centerY} ${right} ${from.centerY + CORNER}`,
    `L${right} ${lane - CORNER} Q${right} ${lane} ${right - CORNER} ${lane}`,
    `L${left + CORNER} ${lane} Q${left} ${lane} ${left} ${lane - CORNER}`,
    `L${left} ${entry + CORNER} Q${left} ${entry} ${left + CORNER} ${entry}`,
    `L${end} ${entry}`,
  ].join(' ');
}

export function marker(kind: string): string {
  return `<marker id="head-${kind}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="head head-${kind}"/></marker>`;
}

export function wire(kind: string, path: string): string {
  return `<path class="wire wire-${kind}" d="${path}" marker-end="url(#head-${kind})"/>`;
}
