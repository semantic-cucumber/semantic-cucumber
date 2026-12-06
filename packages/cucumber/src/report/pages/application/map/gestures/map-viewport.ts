import { shiftInto } from '../panel/panel-reading';

const ZOOM_STEP = 1.25;
const SMALLEST = 0.2;
const LARGEST = 2.5;
const FRAME_MARGIN = 112;
const DRAG_FROM = 4;
const GLIDE_MS = 450;
const ROUTE_LIST_GAP = 4;
const ROUTE_LIST_EDGE = 8;

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The frame the map moves in: it fits the frame at first; the reader zooms in, by its buttons or the wheel held with
 * Ctrl or ⌘ (a pinch), and drags it about. A drag is no click: the arrow under the pointer when it ends stays as it was.
 */
export class MapViewport {
  private readonly view = { scale: 1, x: 0, y: 0 };
  private drag: { readonly x: number; readonly y: number; readonly fromX: number; readonly fromY: number } | null = null;
  private dragged = false;
  private glideEnd: ReturnType<typeof setTimeout> | undefined;
  /** Whether the reader moved the map since it last fitted its frame. */
  moved = false;

  constructor(
    readonly isFull: () => boolean,
    private readonly viewport: HTMLElement,
    private readonly canvas: HTMLElement,
    private readonly map: SVGSVGElement | null,
    private readonly closeRouteList: () => void,
  ) {}

  private place(): void {
    this.canvas.style.transform = `translate(${this.view.x}px,${this.view.y}px) scale(${this.view.scale})`;
  }

  /** The buttons float over the frame: the fitted map starts below them, or they would hide what comes in at its top. */
  private barRoom(): number {
    const bar = this.viewport.querySelector<HTMLElement>('.amap-zoom');
    return bar ? bar.offsetTop + bar.offsetHeight : 0;
  }

  /** In the page, the frame takes the height of the fitted map; full screen, the map fits the frame the window leaves it. */
  fit(): void {
    const { viewport, canvas, view } = this;
    const full = this.isFull();
    const width = canvas.offsetWidth;
    const height = canvas.offsetHeight;
    const room = viewport.clientWidth;
    const bar = this.barRoom();
    const tall = (full ? viewport.clientHeight : window.innerHeight - FRAME_MARGIN) - bar;
    view.scale = width > 0 && room > 0 && tall > 0 ? Math.min(1, room / width, tall / height) : 1;
    view.x = width > 0 ? Math.max(0, (room - width * view.scale) / 2) : 0;
    view.y = bar + (full && height > 0 ? Math.max(0, (tall - height * view.scale) / 2) : 0);
    this.closeRouteList();
    if (!full && height > 0) viewport.style.height = `${Math.ceil(height * view.scale + bar)}px`;
    this.moved = false;
    this.place();
  }

  /** The frame over the whole window, as the board now covers it, or back in the page. */
  setFull(on: boolean): void {
    if (on) this.viewport.style.height = '';
    this.fit();
  }

  zoom(by: 'in' | 'out'): void {
    this.zoomAt(by === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP, this.viewport.clientWidth / 2, this.viewport.clientHeight / 2);
  }

  private zoomAt(factor: number, atX: number, atY: number): void {
    const { view } = this;
    this.closeRouteList();
    const scale = Math.min(LARGEST, Math.max(SMALLEST, view.scale * factor));
    view.x = atX - ((atX - view.x) * scale) / view.scale;
    view.y = atY - ((atY - view.y) * scale) / view.scale;
    view.scale = scale;
    this.moved = true;
    this.place();
  }

  /** The next move of the map is drawn, not jumped: the reader sees where it went. */
  glide(): void {
    this.canvas.classList.add('amap-glide');
    clearTimeout(this.glideEnd);
    this.glideEnd = setTimeout(() => this.canvas.classList.remove('amap-glide'), GLIDE_MS);
  }

  /**
   * The map moves as little as what was lit needs to come into view; lit wider than the frame, the clicked element
   * comes to its middle. Hidden elements (the other nature, filtered out) measure nothing and would pull it aside.
   */
  keepPathInView(clicked: Element | null): void {
    const frame = this.viewport.getBoundingClientRect();
    const lit = (this.map ? Array.from(this.map.querySelectorAll('.path')) : []).filter(isDrawn);
    if (lit.length === 0 || frame.width === 0) return;
    const box = lit.reduce(
      (all, element) => {
        const at = this.landingRect(element);
        return {
          left: Math.min(all.left, at.left),
          right: Math.max(all.right, at.right),
          top: Math.min(all.top, at.top),
          bottom: Math.max(all.bottom, at.bottom),
        };
      },
      { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity },
    );
    const focus = this.map!.querySelector('.node.origin') || clicked;
    const at = focus && isDrawn(focus) ? this.landingRect(focus) : null;
    const dx = shiftInto(box.left, box.right, frame.left, frame.right, at ? at.left + at.width / 2 : null);
    const dy = shiftInto(box.top, box.bottom, frame.top, frame.bottom, at ? at.top + at.height / 2 : null);
    if (dx === 0 && dy === 0) return;
    this.view.x += dx;
    this.view.y += dy;
    this.glide();
    this.place();
  }

  /** The arrow to the middle of the frame, the scale kept; the glide shows where the map went. */
  glideTo(element: Element | null): void {
    if (!element) return;
    const frame = this.viewport.getBoundingClientRect();
    if (frame.width === 0) return;
    const at = this.landingRect(element);
    this.view.x += frame.left + frame.width / 2 - (at.left + at.width / 2);
    this.view.y += frame.top + frame.height / 2 - (at.top + at.height / 2);
    this.glide();
    this.place();
  }

  /** During a glide the screen shows the map on its way: an element is read on the map, then placed where the view lands. */
  private landingRect(element: Element): Rect {
    const { canvas, viewport, view } = this;
    const at = element.getBoundingClientRect();
    const drawn = canvas.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    const drawnScale = canvas.offsetWidth > 0 && drawn.width > 0 ? drawn.width / canvas.offsetWidth : view.scale;
    const ratio = view.scale / drawnScale;
    const left = frame.left + viewport.clientLeft + canvas.offsetLeft + view.x + (at.left - drawn.left) * ratio;
    const top = frame.top + viewport.clientTop + canvas.offsetTop + view.y + (at.top - drawn.top) * ratio;
    return { left, top, width: at.width * ratio, height: at.height * ratio, right: left + at.width * ratio, bottom: top + at.height * ratio };
  }

  /** Under its line more, or over it when the frame ends below; always inside the frame. */
  placeRouteList(list: HTMLElement, more: Element): void {
    const { viewport } = this;
    const frame = viewport.getBoundingClientRect();
    const anchor = more.getBoundingClientRect();
    const left = Math.min(anchor.left - frame.left, viewport.clientWidth - list.offsetWidth - ROUTE_LIST_EDGE);
    const below = anchor.bottom - frame.top + ROUTE_LIST_GAP;
    const above = anchor.top - frame.top - ROUTE_LIST_GAP - list.offsetHeight;
    const top = below + list.offsetHeight <= viewport.clientHeight - ROUTE_LIST_EDGE || above < ROUTE_LIST_EDGE ? below : above;
    list.style.left = `${Math.max(ROUTE_LIST_EDGE, left)}px`;
    list.style.top = `${Math.max(ROUTE_LIST_EDGE, top)}px`;
  }

  /**
   * The frame's own gestures: its zoom buttons, the wheel, the drag; a click that ends a drag stops before the arrow
   * under the pointer. Returns what undoes them.
   */
  listen(zoomed: (zoom: string) => void): () => void {
    const { viewport, canvas } = this;
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element).closest('[data-zoom]');
      if (button) {
        zoomed(button.getAttribute('data-zoom') ?? '');
        return;
      }
      if (this.dragged) {
        event.stopPropagation();
        event.preventDefault();
        this.dragged = false;
      }
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const frame = viewport.getBoundingClientRect();
      this.zoomAt(Math.exp(-event.deltaY * 0.002), event.clientX - frame.left, event.clientY - frame.top);
    };
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as Element).closest('.amap-zoom, .map-legend, .amap-routes')) return;
      this.drag = { x: event.clientX, y: event.clientY, fromX: this.view.x, fromY: this.view.y };
      this.dragged = false;
      canvas.classList.remove('amap-glide');
    };
    const onPointerMove = (event: PointerEvent) => {
      if (this.drag === null) return;
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      if (!this.dragged && Math.abs(dx) + Math.abs(dy) < DRAG_FROM) return;
      if (!this.dragged) this.closeRouteList();
      this.dragged = true;
      this.moved = true;
      viewport.classList.add('dragging');
      this.view.x = this.drag.fromX + dx;
      this.view.y = this.drag.fromY + dy;
      this.place();
    };
    const onPointerUp = () => {
      this.drag = null;
      viewport.classList.remove('dragging');
    };
    const onResize = () => this.fit();
    viewport.addEventListener('click', onClick, true);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('resize', onResize);
    return () => {
      viewport.removeEventListener('click', onClick, true);
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
    };
  }
}

function isDrawn(element: Element): boolean {
  const at = element.getBoundingClientRect();
  return at.width > 0 || at.height > 0;
}
