import type { CaptureLegendScreen } from './pages/front-pages-view';
import { envelopeOf, roundedPath, type PageElementCard } from '../../../../model/judgements/project/front-facet';
import type { ViewText, CatalogText } from '../../../../support/view-text';
import { shownAt } from '../../../ui/text/html-text';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { createReplayAnimator } from '../back/explorer/screens/scenario/replay/replay-animation';
import { rebuildFrameInto, rrwebOfPage, type Mirror, type RebuiltFrame } from '../back/explorer/screens/scenario/replay/rebuild-frame';
import { drawingNodeOf, shownPlaceOf } from '../back/explorer/screens/scenario/replay/shown-place';
import { revealInFrame } from '../back/explorer/screens/scenario/replay/reveal-in-frame';
import { replayDocumentsOf, type ReplayStore, type SnapshotFrame } from '../back/explorer/screens/scenario/replay/replay-assets';
import { escapeHtml } from '../../../../support/html-escape';

/** Where a capture was taken: a frame of a scenario's replay. */
export interface CaptureAt {
  readonly scenario: string;
  readonly frame: number;
}

/** An element as the run met it on a frame: where it stood, and the nodes that make it. */
export interface ElementShot extends CaptureAt {
  readonly nodeIds?: readonly number[];
  readonly enclosingRole?: string;
  readonly box?: Box;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

type CapturedFrame = RebuiltFrame & SnapshotFrame;

/** A page's capture as mounted: each tab frames its own elements on it. */
export interface PageCapture {
  readonly frame: (cards: readonly PageElementCard[], dashed: boolean, legend: (framed: number) => CaptureLegendScreen | null) => void;
  readonly annot: Element;
}

/** The reader's words the captures say: the title of a rebuilt page, a stack's fold, a legend, why there is no capture. */
export interface CaptureWords {
  readonly translate: (text: ViewText) => string;
  readonly translateKey: (key: string, params?: Readonly<Record<string, unknown>>) => string;
}

// Space kept between a card and the outline: half the grid gap, so that the line runs between neighbours.
const ENVELOPE_PAD = 10;

/**
 * The front's captures: a page as the run saw it, rebuilt from its replay and shrunk to a card or a sheet, an element
 * cut out of its frame, the elements of a tab framed over a capture, and the outline around an unfolded stack.
 */
export class FrontCaptures {
  private readonly documents;
  private readonly animator = createReplayAnimator();

  constructor(
    private readonly model: ReportModel,
    private readonly words: CaptureWords,
  ) {
    this.documents = replayDocumentsOf(model.execution as ReplayStore | null);
  }

  /** Whether the page carries what rebuilds a capture: only a report that replays embeds it. */
  get shown(): boolean {
    return Boolean(rrwebOfPage());
  }

  /** The frame a capture was taken on, when the run kept it. */
  frameAt(at: CaptureAt | undefined): CapturedFrame | undefined {
    const run =
      at && this.model.execution
        ? (
            this.model.execution as unknown as {
              readonly byScenario: Readonly<Record<string, { readonly replay?: { readonly frames: readonly CapturedFrame[] } }>>;
            }
          ).byScenario[at.scenario]
        : undefined;
    return run?.replay?.frames[at!.frame];
  }

  /** A captured page shrunk to `width`, as high as `maxHeight` at most; or what says there is none. */
  mount(
    holder: HTMLElement,
    at: CaptureAt | undefined,
    width: number,
    maxHeight: number | undefined,
    noCapture: CatalogText | null,
  ): { iframe: HTMLIFrameElement; scale: number; mirror: Mirror } | null {
    holder.innerHTML = '';
    if (noCapture) {
      holder.innerHTML = `<div class="fp-noshot"${shownAt('noCapture')}>${escapeHtml(this.words.translate(noCapture))}</div>`;
      return null;
    }
    const frame = this.frameAt(at)!;
    const mirror = rrwebOfPage()!.createMirror();
    const iframe = this.rebuild(holder, frame, mirror);
    const scale = width / frame.viewport.width;
    iframe.style.transform = `scale(${scale})`;
    if (maxHeight !== undefined) holder.style.height = `${Math.min(maxHeight, frame.viewport.height * scale)}px`;
    return { iframe, scale, mirror };
  }

  /** A page's capture in a card of the grid, as wide as the card. */
  mountShot(holder: HTMLElement, at: CaptureAt | undefined, capturable: boolean): void {
    this.mount(holder, at, holder.clientWidth, undefined, capturable ? null : { key: 'front.capture.none' });
  }

  /** A page's capture over its tabs, mounted once: each tab then frames its own elements on it. */
  mountPage(host: Element, at: CaptureAt | undefined, noCapture: CatalogText | null): PageCapture {
    const annot = host.querySelector<HTMLElement>('.fp-annot')!;
    const legendOf = host.querySelector<HTMLElement & { shownView?: unknown }>('.fp-legend')!;
    // As wide as the tabs and cards below it: one column, one width.
    const capture = this.mount(annot, at, annot.clientWidth || 1040, 640, noCapture);
    if (!capture) {
      legendOf.textContent = '';
      return { frame: () => undefined, annot };
    }
    let place = () => undefined as void;
    // `dashed`: what tests leave aside; otherwise a read element in green, an acted one in blue.
    const frame = (cards: readonly PageElementCard[], dashed: boolean, legend: (framed: number) => CaptureLegendScreen | null) => {
      place = () => {
        annot.querySelectorAll('.fp-hot').forEach((hot) => hot.remove());
        let framed = 0;
        cards.forEach((card, index) => {
          const rects = rectsOf(card, capture.mirror, capture.iframe);
          rects.forEach((rect, copy) => {
            const hot = document.createElement('div');
            hot.className = 'fp-hot' + (dashed ? ' untouched' : card.family === 'touch' ? ' target' : '');
            hot.dataset['c'] = String(index);
            Object.assign(hot.style, {
              left: `${rect.left * capture.scale}px`,
              top: `${rect.top * capture.scale}px`,
              width: `${rect.width * capture.scale}px`,
              height: `${rect.height * capture.scale}px`,
            });
            if (copy === 0) hot.innerHTML = `<span class="fp-hot-tag">${escapeHtml(card.name)}</span>`;
            annot.appendChild(hot);
          });
          if (rects.length) framed++;
        });
        const shownLegend = legend(framed);
        legendOf.shownView = shownLegend;
        legendOf.innerHTML = shownLegend ? this.legendHtml(shownLegend) : '';
        if (shownLegend) legendOf.dataset['shown'] = 'nothing framed absent';
      };
      requestAnimationFrame(() => requestAnimationFrame(() => place()));
    };
    try {
      capture.iframe.contentDocument?.fonts.ready.then(() => place());
    } catch {}
    return { frame, annot };
  }

  /** The element itself, cut out of the frame where the run met it: centred, a margin of context around it, never enlarged. */
  mountElement(holder: HTMLElement, shot: ElementShot, css: string | undefined, margin = 24): void {
    const frame = this.frameAt(shot);
    if (!frame || !frame.snapshot || !rrwebOfPage()) return;
    const mirror = rrwebOfPage()!.createMirror();
    const iframe = this.rebuild(holder, frame, mirror);
    requestAnimationFrame(() => frameElement(holder, iframe, elementBox(mirror, iframe, shot, css), margin));
  }

  /** One outline per unfolded stack, around the cards themselves: a staircase when the group wraps, never its bounding box. */
  drawEnvelopes(container: Element, fold: (slot: string) => void): void {
    container.querySelectorAll<HTMLElement>('.fe-grid').forEach((grid) => {
      const draw = () => {
        grid.querySelectorAll(':scope > .fp-envelope, :scope > .fp-env-fold').forEach((old) => old.remove());
        const banded = () => Array.from(grid.querySelectorAll<HTMLElement>(':scope > .fe-card[data-band]'));
        const slots = [...new Set(banded().map((card) => card.dataset['band']!))];
        slots.forEach((slot) => {
          const members = banded().filter((card) => card.dataset['band'] === slot);
          // Fractional columns leave neighbours a hair apart: a slight overlap, snapped to 2px, keeps the outline one piece.
          const origin = grid.getBoundingClientRect();
          const snap = (value: number) => Math.round(value / 2) * 2;
          const rects = members.map((card) => {
            const box = card.getBoundingClientRect();
            const pad = ENVELOPE_PAD + 1;
            const left = snap(box.left - origin.left - pad);
            const top = snap(box.top - origin.top - pad);
            return { left, top, width: snap(box.right - origin.left + pad) - left, height: snap(box.bottom - origin.top + pad) - top };
          });
          const paths = envelopeOf(rects as never)
            .map((loop) => `<path d="${roundedPath(loop, 14)}"/>`)
            .join('');
          grid.insertAdjacentHTML('afterbegin', `<svg class="fp-envelope" width="${grid.scrollWidth}" height="${grid.scrollHeight}">${paths}</svg>`);
          const first = members[0]!;
          const label = document.createElement('a');
          label.className = 'fp-fold fp-env-fold';
          label.textContent = this.words.translateKey('front.stack.fold', { label: first.dataset['bandLabel'] || '' });
          label.style.left = `${first.offsetLeft + 12}px`;
          label.style.top = `${first.offsetTop - ENVELOPE_PAD}px`;
          label.addEventListener('click', (event) => {
            event.stopPropagation();
            fold(slot);
          });
          grid.appendChild(label);
        });
      };
      draw();
      if (grid.querySelector('.fe-card[data-band]')) new ResizeObserver(() => draw()).observe(grid);
    });
  }

  // A frame rebuilt as a capture: the containers the app scrolls on its own stand where the capture found them.
  private rebuild(holder: Element, frame: CapturedFrame, mirror: Mirror): HTMLIFrameElement {
    const iframe = rebuildFrameInto(holder, frame, mirror, {
      rrweb: rrwebOfPage()!,
      documentOf: this.documents.documentOf,
      title: this.words.translateKey('front.capture.iframeTitle'),
    });
    this.animator.scrolledNodes(this.documents.snapshotOf(frame) as never).forEach(({ nodeId, top, left }) => {
      const node = mirror.getNode(nodeId) as (Element & { scrollTo?: (options: ScrollToOptions) => void }) | null;
      if (node && node.scrollTo) node.scrollTo({ top, left, behavior: 'instant' });
    });
    return iframe;
  }

  // The framed count may carry markup from the catalog; what is absent is plain text.
  private legendHtml(legend: CaptureLegendScreen): string {
    if (legend.nothing) return escapeHtml(this.words.translate(legend.nothing));
    return `${this.words.translate(legend.framed!)}${legend.absent ? escapeHtml(this.words.translate(legend.absent)) : ''}.`;
  }
}

/** The front's captures for a model, in the reader's words. */
export function frontCapturesOf(model: ReportModel, words: CaptureWords): FrontCaptures {
  return new FrontCaptures(model, words);
}

// A card is framed by its nodes, each copy apart; else by its CSS, every match enclosed (a list, a row per item).
function rectsOf(card: PageElementCard, mirror: Mirror, iframe: HTMLIFrameElement): { left: number; top: number; width: number; height: number }[] {
  const byNode = (card.nodeIds || [])
    .map((id) => mirror.getNode(id))
    .filter((node): node is Element & { scrollTo?: unknown } => Boolean(node && node.getBoundingClientRect))
    .flatMap((node) => {
      const place = shownPlaceOf(node, undefined);
      return place && !place.unseen ? [{ left: place.rect.x, top: place.rect.y, width: place.rect.width, height: place.rect.height }] : [];
    });
  if (byNode.length || !card.css) return byNode;
  let found: { x: number; y: number; width: number; height: number }[] = [];
  try {
    found = Array.from(iframe.contentDocument!.querySelectorAll(card.css)).flatMap((node) => {
      const place = shownPlaceOf(node, undefined);
      return place && !place.unseen ? [place.rect] : [];
    });
  } catch {}
  if (!found.length) return [];
  const left = Math.min(...found.map((box) => box.x));
  const top = Math.min(...found.map((box) => box.y));
  return [{ left, top, width: Math.max(...found.map((box) => box.x + box.width)) - left, height: Math.max(...found.map((box) => box.y + box.height)) - top }];
}

// The element's real box in the rebuilt page, found by its nodes, else by its CSS selector; the recorded box last.
function elementBox(mirror: Mirror, iframe: HTMLIFrameElement, shot: ElementShot, css: string | undefined): Box {
  let nodes: Element[] = (shot.nodeIds || [])
    .map((id) => mirror.getNode(id))
    .filter((node): node is Element & { scrollTo?: unknown } => Boolean(node && node.getBoundingClientRect));
  // Touched through one of its parts (a dialog's button): the element is the part's enclosing one.
  if (shot.enclosingRole) nodes = nodes.map((node) => (node.closest && node.closest(`[role="${shot.enclosingRole}"]`)) || node);
  if (!nodes.length && css)
    try {
      nodes = Array.from(iframe.contentDocument!.querySelectorAll(css));
    } catch {}
  // A frame taken before a gesture may hold its target off screen: the browser scrolls it into view before acting, so
  // does the shot.
  if (nodes[0]) revealInFrame(drawingNodeOf(nodes[0]), iframe.contentWindow!);
  const rects = nodes.flatMap((node) => {
    const place = shownPlaceOf(node, undefined);
    return place && !place.unseen ? [place.rect] : [];
  });
  if (!rects.length) return shot.box!;
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
}

// Enlarged: the element at its real size at most, with the screen around it for context.
function frameElement(holder: HTMLElement, iframe: HTMLIFrameElement, box: Box, margin: number): void {
  const width = holder.clientWidth;
  const height = holder.clientHeight;
  const scale = Math.min(1, width / (box.width + 2 * margin), height / (box.height + 2 * margin));
  // Centred on the element, but never past the page's edge: no empty band beside the capture.
  const offset = (room: number, page: number, centre: number) =>
    page * scale <= room ? (room - page * scale) / 2 : Math.min(0, Math.max(room - page * scale, room / 2 - centre * scale));
  const left = offset(width, Number(iframe.width), box.x + box.width / 2);
  const top = offset(height, Number(iframe.height), box.y + box.height / 2);
  iframe.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
  const ring = document.createElement('div');
  ring.className = 'fp-el-ring';
  Object.assign(ring.style, {
    left: `${left + box.x * scale - 3}px`,
    top: `${top + box.y * scale - 3}px`,
    width: `${box.width * scale + 6}px`,
    height: `${box.height * scale + 6}px`,
  });
  holder.appendChild(ring);
}
