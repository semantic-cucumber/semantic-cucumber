import { OPEN_POPOVER_ATTRIBUTE } from '@semantic-cucumber/replay/snapshot-restore';

export interface SerializedAttributes {
  getMeta(node: Node): { readonly attributes?: Readonly<Record<string, unknown>> } | null;
}

interface CapturedPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface CapturedPopover {
  readonly popover: HTMLElement;
  readonly rank: number | null;
  readonly place: CapturedPlace | null;
}

// rrweb rebuilds an open modal dialog as a mere open one, and an open popover closed: only the browser held them on
// top of the page. Modals first, since opening one closes the popovers already open. A modal takes the focus as it
// opens, which the report keeps: the reader's keys must not reach the rebuilt page.
export function reopenTopLayer(page: Document, serialized: SerializedAttributes, report: Document = document): void {
  const focused = report.activeElement;
  page.querySelectorAll<HTMLDialogElement>('dialog[rr_open_mode="modal"]').forEach(reopenModal);
  let autoOpen = false;
  for (const { popover, rank, place } of popoversByRank(page)) {
    const auto = popover.getAttribute('popover') !== 'manual';
    // Two such menus close each other unless the browser knows which one opened the other, which the rebuild lost.
    if (rank !== null && auto && autoOpen) popover.setAttribute('popover', 'manual');
    autoOpen ||= auto;
    reopenPopover(popover, place, serialized);
  }
  if (focused instanceof HTMLElement && report.activeElement !== focused) focused.focus({ preventScroll: true });
}

function popoversByRank(page: Document): CapturedPopover[] {
  return Array.from(page.querySelectorAll<HTMLElement>(`[${OPEN_POPOVER_ATTRIBUTE}]`))
    .map((popover) => capturedPopoverOf(popover))
    .sort((lower, upper) => (lower.rank ?? 0) - (upper.rank ?? 0));
}

// "x y width height rank", or the rank alone for a popover captured while it still moved. A capture made before either
// was kept marks an open popover with an empty value.
function capturedPopoverOf(popover: HTMLElement): CapturedPopover {
  const mark = (popover.getAttribute(OPEN_POPOVER_ATTRIBUTE) ?? '').trim();
  const values = mark === '' ? [] : mark.split(/\s+/).map(Number);
  if (values.some((value) => !Number.isFinite(value)) || (values.length !== 1 && values.length !== 5)) return { popover, rank: null, place: null };
  if (values.length === 1) return { popover, rank: values[0]!, place: null };
  const [x, y, width, height, rank] = values as [number, number, number, number, number];
  return { popover, rank, place: { x, y, width, height } };
}

function reopenModal(modal: HTMLDialogElement): void {
  modal.removeAttribute('open');
  try {
    modal.showModal();
  } catch {
    modal.setAttribute('open', '');
    return;
  }
  settle(modal);
}

function reopenPopover(popover: HTMLElement, place: CapturedPlace | null, serialized: SerializedAttributes): void {
  try {
    popover.showPopover();
  } catch {
    return;
  }
  if (place !== null) pin(popover, place);
  settle(popover);
  scrollAgain(popover, serialized);
}

// Where the app drew it, whatever placed it there: a script, a CSS anchor on the button that opened it, lost in the
// rebuild, or a size taken from that button.
function pin(popover: HTMLElement, place: CapturedPlace): void {
  const style: Readonly<Record<string, string>> = {
    position: 'fixed',
    inset: 'auto',
    margin: '0',
    left: `${place.x}px`,
    top: `${place.y}px`,
    width: `${place.width}px`,
    height: `${place.height}px`,
    'box-sizing': 'border-box',
    transform: 'none',
    translate: 'none',
    scale: 'none',
    rotate: 'none',
    'position-area': 'none',
    'position-try-fallbacks': 'none',
    'min-width': '0',
    'min-height': '0',
    'max-width': 'none',
    'max-height': 'none',
  };
  for (const [property, value] of Object.entries(style)) popover.style.setProperty(property, value, 'important');
}

// What opens may slide or grow into place: settled at once, after it is pinned, it is measured where it ends up.
function settle(element: HTMLElement): void {
  for (const animation of element.getAnimations?.({ subtree: true }) ?? [])
    try {
      animation.finish();
    } catch {}
}

// rrweb scrolls a node as it rebuilds it, while its popover is still closed: nothing moves then.
function scrollAgain(popover: HTMLElement, serialized: SerializedAttributes): void {
  for (const element of [popover, ...Array.from(popover.querySelectorAll('*'))]) {
    const attributes = serialized.getMeta(element)?.attributes;
    if (typeof attributes?.['rr_scrollTop'] === 'number') element.scrollTop = attributes['rr_scrollTop'];
    if (typeof attributes?.['rr_scrollLeft'] === 'number') element.scrollLeft = attributes['rr_scrollLeft'];
  }
}
