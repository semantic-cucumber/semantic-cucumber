import type { ReplayRect } from './replay-animation';

export interface ShownPlace {
  readonly rect: ReplayRect;
  /** Placed on an ancestor: the element itself drew nothing on screen. */
  readonly unseen: boolean;
}

export type MeasureElement = (element: Element) => ReplayRect;

export const ELEMENT_BOX_GLOBAL = 'semanticElementBox';

const ownBox: MeasureElement = (element) => element.getBoundingClientRect() as ReplayRect;

const pageMeasure: MeasureElement = (element) => ((globalThis as Record<string, unknown>)[ELEMENT_BOX_GLOBAL] as MeasureElement | undefined ?? ownBox)(element);

export function drawn(rect: ReplayRect | undefined): rect is ReplayRect {
  return rect !== undefined && rect.width * rect.height > 0;
}

// A rebuilt host in display: contents draws nothing: measured as the capture measured it, it follows the page as it
// scrolls, which its captured box does not. An empty box would frame the page's origin, the logo.
export function shownPlaceOf(node: Element | null, captured: ReplayRect | undefined, measure: MeasureElement = pageMeasure): ShownPlace | null {
  const rebuilt = node?.getBoundingClientRect ? measure(node) : undefined;
  if (drawn(rebuilt)) return { rect: rebuilt, unseen: false };
  if (drawn(captured)) return { rect: captured, unseen: false };
  for (let ancestor = node?.parentElement ?? null; ancestor !== null; ancestor = ancestor.parentElement) {
    const rect = ownBox(ancestor);
    if (drawn(rect)) return { rect, unseen: true };
  }
  return null;
}

// Scrolling an element that draws no box moves nothing: its first descendant that draws one is scrolled to, read as
// the capture reads it, or a tooltip out of the flow or a hidden element would be scrolled to instead. A page taken
// down, the reader having moved on, has no style left to read.
export function drawingNodeOf(node: Element): Element {
  if (drawn(ownBox(node)) || !node.ownerDocument.defaultView) return node;
  return firstDrawingIn(node) ?? node;
}

function firstDrawingIn(parent: Element): Element | undefined {
  for (const child of Array.from(parent.children)) {
    const style = child.ownerDocument.defaultView!.getComputedStyle(child);
    if (style.display === 'contents') {
      const inside = firstDrawingIn(child);
      if (inside !== undefined) return inside;
    } else if (style.position !== 'absolute' && style.position !== 'fixed') {
      if (!isHidden(child, style) && drawn(ownBox(child))) return child;
      const inside = style.opacity !== '0' ? firstDrawingIn(child) : undefined;
      if (inside !== undefined) return inside;
    }
  }
  return undefined;
}

function isHidden(element: Element, style: CSSStyleDeclaration): boolean {
  if (typeof element.checkVisibility === 'function') return !element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  return style.visibility === 'hidden' || style.visibility === 'collapse';
}
