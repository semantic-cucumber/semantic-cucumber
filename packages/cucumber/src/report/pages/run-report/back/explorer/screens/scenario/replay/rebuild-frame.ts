import { reopenTopLayer, type SerializedAttributes } from './reopen-top-layer';

/** The mirror rrweb keeps of a rebuilt page: a node by the id it had at capture. */
export interface Mirror extends SerializedAttributes {
  getNode(id: number): (Element & { scrollTo?: unknown }) | null;
}

/** The rrweb rebuild the page carries, as the report calls it. */
export interface RrwebSnapshot {
  createMirror(): Mirror;
  createCache(): unknown;
  rebuildIntoSandboxedIframe(
    snapshot: unknown,
    options: { root: Element; mirror: Mirror; cache: unknown; iframeAttributes: Record<string, string> },
  ): { iframe: HTMLIFrameElement };
}

/** A frame of the run, as its rebuild reads it: the size of its window and where it was scrolled. */
export interface RebuiltFrame {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly scroll: { readonly x: number; readonly y: number };
}

/** What rebuilds a frame: rrweb, the page of a frame with its assets inlined, and how the rebuilt page is titled. */
export interface FrameRebuild<Frame> {
  readonly rrweb: RrwebSnapshot;
  readonly documentOf: (frame: Frame) => unknown;
  readonly title: string;
}

/** The rrweb rebuild the page carries, when it carries one: only a report that replays embeds it. */
export function rrwebOfPage(): RrwebSnapshot | undefined {
  return (globalThis as { rrwebSnapshot?: RrwebSnapshot }).rrwebSnapshot;
}

/** A frame of the run rebuilt offline into `holder`: the page as it really was at that instant, scrolled as it was. */
export function rebuildFrameInto<Frame extends RebuiltFrame>(holder: Element, frame: Frame, mirror: Mirror, rebuild: FrameRebuild<Frame>): HTMLIFrameElement {
  const iframe = rebuild.rrweb.rebuildIntoSandboxedIframe(rebuild.documentOf(frame), {
    root: holder,
    mirror,
    cache: rebuild.rrweb.createCache(),
    iframeAttributes: { title: rebuild.title, width: String(frame.viewport.width), height: String(frame.viewport.height) },
  }).iframe;
  // rrweb writes the rebuilt document without closing it: left open, it keeps the report itself « loading » forever.
  try {
    iframe.contentDocument?.close();
  } catch {}
  // Before scrolling: a modal reopened may scroll to the field it focuses.
  if (iframe.contentDocument) reopenTopLayer(iframe.contentDocument, mirror, holder.ownerDocument);
  try {
    iframe.contentWindow?.scrollTo(frame.scroll.x, frame.scroll.y);
  } catch {}
  return iframe;
}
