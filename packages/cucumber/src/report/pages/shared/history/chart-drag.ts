import { timeAtOf, viewXOf, type ChartFrame } from './history-chart-geometry';

const SMALLEST_DRAG = 6;

/** A range chosen by dragging across the curve, followed by the hand while it drags: a gesture without an answer feels broken. */
export function followDrags(svg: SVGSVGElement, frameNow: () => ChartFrame | null, onRange: (from: number, to: number) => void): () => void {
  let start: { readonly x: number; readonly at: number; readonly view: number; readonly frame: ChartFrame } | null = null;
  const box = () => svg.getBoundingClientRect();
  const onDown = (event: MouseEvent) => {
    const frame = frameNow();
    if (frame === null || (event.target as Element).classList.contains('dot')) return;
    start = { x: event.clientX, at: timeAtOf(frame, box(), event.clientX), view: viewXOf(frame, box(), event.clientX), frame };
    event.preventDefault();
  };
  const onMove = (event: MouseEvent) => {
    if (start === null) return;
    const frame = frameNow() ?? start.frame;
    let dragged = svg.querySelector('.drag');
    if (!dragged) {
      dragged = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      dragged.setAttribute('class', 'sel drag');
      svg.insertBefore(dragged, svg.firstChild);
    }
    const at = viewXOf(frame, box(), event.clientX);
    const from = Math.min(start.view, at);
    const to = Math.max(start.view, at);
    dragged.setAttribute('x', from.toFixed(1));
    dragged.setAttribute('width', (to - from).toFixed(1));
    dragged.setAttribute('y', String(frame.top));
    dragged.setAttribute('height', String(frame.height - frame.top - frame.bottom));
  };
  const onUp = (event: MouseEvent) => {
    if (start === null) return;
    const frame = frameNow() ?? start.frame;
    const moved = Math.abs(event.clientX - start.x);
    const end = timeAtOf(frame, box(), event.clientX);
    const began = start.at;
    start = null;
    svg.querySelector('.drag')?.remove();
    if (moved < SMALLEST_DRAG) return;
    onRange(began, end);
  };
  svg.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  return () => {
    svg.removeEventListener('mousedown', onDown);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
}
