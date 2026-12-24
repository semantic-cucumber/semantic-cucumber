import { Window } from '../page-window';
import { withServedScriptsInlined } from '../shell/served/served-scripts-inlined';

const TIERS = /\bt-(low|mid|high)\b/;

export interface OpenPage {
  readonly document: Document;
  readonly close: () => Promise<void>;
  readonly settle: () => Promise<void>;
}

export async function openPage(html: string, url = 'http://localhost/'): Promise<OpenPage> {
  // A replay animates frame after frame: without a bound, the page never settles. happy-dom reads
  // `preventTimerLoops` although its option type leaves it out.
  const timer = { maxTimeout: 2000, maxIntervalTime: 2000, maxIntervalIterations: 20, preventTimerLoops: true };
  const window = new Window({ url, settings: { timer } });
  teachFrameElement(window);
  // The dictionary of a page of the server comes apart: written in, as its server would answer it.
  window.document.write(withServedScriptsInlined(html));
  await window.happyDOM.waitUntilComplete();
  return {
    document: window.document as unknown as Document,
    settle: () => window.happyDOM.waitUntilComplete(),
    close: async () => {
      // A click records the address in a microtask: closing before it would run the page on a torn-down document.
      await new Promise((settled) => setTimeout(settled));
      await window.happyDOM.close();
    },
  };
}

/**
 * happy-dom leaves `frameElement` null inside an iframe: the replay's rebuild, which checks it is inside its sandboxed
 * iframe, then refuses, and a front's report stops before its tabs.
 */
export function teachFrameElement(window: Window): void {
  const probe = window.document.createElement('iframe');
  window.document.body.appendChild(probe);
  const framePrototype = Object.getPrototypeOf(probe.contentWindow);
  emptyOnOpen(probe.contentDocument as unknown as Document);
  probe.remove();
  Object.defineProperty(framePrototype, 'frameElement', {
    configurable: true,
    get(this: Window) {
      const frames = this.parent === this ? [] : Array.from(this.parent.document.querySelectorAll('iframe'));
      return frames.find((frame) => frame.contentWindow === this) ?? null;
    },
  });
}

/**
 * A document opened is empty in a browser. happy-dom writes an `<html>` there at once, then refuses the one of the
 * capture rrweb rebuilds: the document of an iframe is emptied again, unless `write` opened it, which needs its elements.
 */
function emptyOnOpen(document: Document): void {
  // Each window has a class of document of its own: what opens them all is on the one they extend.
  let shared = Object.getPrototypeOf(document) as Document;
  while (!Object.hasOwn(shared, 'open')) shared = Object.getPrototypeOf(shared) as Document;
  const open = shared.open as () => Document;
  const { write } = shared;
  let writing = false;
  shared.open = function (this: Document) {
    const opened = open.call(this);
    if (!writing && this.defaultView?.parent !== this.defaultView) this.replaceChildren();
    return opened as never;
  };
  shared.write = function (this: Document, ...text: string[]) {
    const outer = writing;
    writing = true;
    try {
      write.apply(this, text);
    } finally {
      writing = outer;
    }
  };
}

/**
 * The text an element shows, one line per text, with what the eye reads besides the text: a hidden part, a title, a
 * tier colour. Hidden parts are kept, marked: content folded away is content all the same.
 */
export function shownText(root: Element): string {
  const lines: string[] = [];
  const visit = (node: Node, depth: number, hidden: boolean): void => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text !== '') lines.push(`${'  '.repeat(depth)}${hidden ? '(hidden) ' : ''}${text}`);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (['SCRIPT', 'STYLE'].includes(element.tagName)) return;
    const isHidden = hidden || element.hasAttribute('hidden');
    const marks = [
      element.getAttribute('title') ? `title: ${element.getAttribute('title')}` : '',
      TIERS.exec(element.getAttribute('class') ?? '')?.[0] ?? '',
      element.tagName === 'OPTION' ? `option: ${element.textContent?.trim()}` : '',
    ].filter(Boolean);
    if (marks.length > 0) lines.push(`${'  '.repeat(depth)}[${marks.join(' · ')}]`);
    if (element.tagName === 'OPTION') return;
    for (const child of Array.from(element.childNodes)) visit(child, depth + 1, isHidden);
  };
  visit(root, 0, false);
  return lines.join('\n');
}

/** What the rail shows of its projects, the views of its foot left out: the dialog and the settings are read through their gestures. */
export function railShownIn(document: Document): unknown {
  const { arrange: _arrange, settings: _settings, ...rail } = JSON.parse(document.getElementById('railView')?.textContent ?? 'null') as Record<string, unknown>;
  return rail;
}
