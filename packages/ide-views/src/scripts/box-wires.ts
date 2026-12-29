import { boxScale, horizontalCurve, httpWireKind, inputWireKind, marker, outputWireKind, returnLanes, returnWireKind, verticalCurve, wire, type Bounds } from './box-geometry';
import { findById } from './dom-element';

const MARKED_KINDS = ['in', 'out', 'call', 'faded', 'ko', 'unchecked'];

// Geometry is read from offsets, so scaling a wide Box down to the panel keeps the wires in place.
function boundsOf(stage: Element, element: HTMLElement): Bounds {
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = element;
  while (node && node !== stage) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight, centerX: left + element.offsetWidth / 2, centerY: top + element.offsetHeight / 2 };
}

function sideWires(stage: HTMLElement, core: Bounds): string {
  let paths = '';
  stage.querySelectorAll<HTMLElement>('.in .card').forEach((card) => {
    const bounds = boundsOf(stage, card);
    paths += wire(inputWireKind(card), horizontalCurve(bounds.right, bounds.centerY, core.left, core.centerY));
  });
  stage.querySelectorAll<HTMLElement>('.out .card').forEach((card) => {
    const bounds = boundsOf(stage, card);
    paths += wire(outputWireKind(card), horizontalCurve(core.right, core.centerY, bounds.left, bounds.centerY));
  });
  return paths;
}

function returnWires(stage: HTMLElement, core: Bounds): string {
  const edgesOf = (selector: string) => [...stage.querySelectorAll<HTMLElement>(selector)].map((node) => boundsOf(stage, node));
  const lowest = Math.max(core.bottom, ...edgesOf('.side').map((side) => side.bottom));
  const rightmost = Math.max(core.right, ...edgesOf('.out .card').map((card) => card.right));
  const returns = [...stage.querySelectorAll<HTMLElement>('.return')].flatMap((label) => {
    const card = stage.querySelector<HTMLElement>(`.out .card[data-answer="${label.dataset.return}"]`);
    return card === null ? [] : [{ label, from: boundsOf(stage, card) }];
  });
  return returnLanes(returns, { lowest, rightmost, core })
    .map(({ returned: { label }, path, left, top }) => {
      label.style.left = `${left}px`;
      label.style.top = `${top}px`;
      return wire(returnWireKind(label), path);
    })
    .join('');
}

function triggerWires(stage: HTMLElement, core: Bounds): string {
  const triggers = stage.querySelector<HTMLElement>('.triggers');
  if (!triggers) return '';
  const actor = boundsOf(stage, triggers);
  if (stage.classList.contains('by-event')) return wire('call', verticalCurve(actor.centerX, actor.bottom, core.centerX, core.top));
  const http = findById('http');
  if (http) {
    http.style.left = (core.centerX + 18 + actor.centerX + 18) / 2 + 'px';
    http.style.top = (core.top + actor.bottom) / 2 + 'px';
  }
  return wire('call', verticalCurve(actor.centerX - 18, actor.bottom, core.centerX - 18, core.top)) + wire(httpWireKind(http), verticalCurve(core.centerX + 18, core.top, actor.centerX + 18, actor.bottom));
}

function fitToView(stage: HTMLElement): void {
  const frame = stage.parentElement!;
  const fit = boxScale(frame.clientWidth, stage.offsetWidth);
  stage.style.transformOrigin = fit.origin;
  stage.style.transform = fit.scale < 1 ? 'scale(' + fit.scale + ')' : 'none';
  stage.style.marginRight = fit.marginRight;
  stage.style.marginLeft = fit.marginLeft;
  frame.style.height = stage.offsetHeight * fit.scale + 'px';
}

// Looked up at each drawing: a page may replace its Box, as the composer does at each edit.
export function drawBox(): void {
  const stage = findById('stage');
  const svg = findById('wires');
  const core = findById('core');
  if (!stage || !svg || !core || stage.offsetParent === null) return;
  stage.style.transform = 'none';
  const coreBounds = boundsOf(stage, core);
  const paths = '<defs>' + MARKED_KINDS.map(marker).join('') + '</defs>' + sideWires(stage, coreBounds) + returnWires(stage, coreBounds) + triggerWires(stage, coreBounds);
  svg.setAttribute('width', String(stage.offsetWidth));
  svg.setAttribute('height', String(stage.offsetHeight));
  svg.innerHTML = paths;
  fitToView(stage);
}
