// `scrollIntoView` inside the frame would scroll the report too: each scrolling ancestor, then the frame's own window,
// is moved by hand so that the element stands in view, the frame only. An open popover or a modal is drawn over the
// page: what lies under it in the document does not clip it, and scrolling it would part it from the button it hangs
// from. The climb stops there.
export function revealInFrame(node: Element, win: Window): void {
  try {
    const layer = topLayerHolding(node);
    if (layer === node) return;
    for (let box = node.parentElement; box; box = box.parentElement) {
      scrollToShow(node, box, win);
      if (box === layer) return;
    }
    scrollWindowToShow(node, win);
  } catch {}
}

function topLayerHolding(node: Element): Element | null {
  for (let element: Element | null = node; element; element = element.parentElement) if (drawnOnTop(element)) return element;
  return null;
}

function drawnOnTop(element: Element): boolean {
  try {
    return element.matches(':popover-open') || element.matches('dialog:modal');
  } catch {
    return false;
  }
}

function scrollToShow(node: Element, box: Element, win: Window): void {
  const style = win.getComputedStyle(box);
  if (!/(auto|scroll)/.test(style.overflowY + style.overflowX)) return;
  const outer = box.getBoundingClientRect();
  const inner = node.getBoundingClientRect();
  if (inner.top < outer.top || inner.bottom > outer.bottom) box.scrollTop += inner.top - outer.top - (outer.height - inner.height) / 2;
  if (inner.left < outer.left || inner.right > outer.right) box.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
}

function scrollWindowToShow(node: Element, win: Window): void {
  const rect = node.getBoundingClientRect();
  if (rect.top >= 0 && rect.bottom <= win.innerHeight && rect.left >= 0 && rect.right <= win.innerWidth) return;
  win.scrollBy(rect.left < 0 || rect.right > win.innerWidth ? rect.left - (win.innerWidth - rect.width) / 2 : 0, rect.top - (win.innerHeight - rect.height) / 2);
}
