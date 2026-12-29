export interface PageInEditor<Received, Sent> {
  readonly posted: Sent[];
  readonly kept: () => unknown;
  readonly send: (message: Received) => void;
}

const SCRIPT = /<script nonce="[^"]*">([\s\S]*?)<\/script>/g;
// The editor serves the icons' stylesheet: under test, a link to it would only be a failed download.
const STYLESHEET = /<link rel="stylesheet"[^>]*>/g;

type Listen = (type: string, listener: EventListenerOrEventListenerObject) => void;

let heard: (() => void)[] = [];

function remembering(target: Window | Document): Listen {
  const listen: Listen = target.addEventListener.bind(target);
  return (type, listener) => {
    listen(type, listener);
    heard.push(() => target.removeEventListener(type, listener));
  };
}

window.addEventListener = remembering(window);
document.addEventListener = remembering(document);

// One document serves every page a test file opens: what a page listens to must end with it.
function closeThePageBefore(): void {
  heard.forEach((stopListening) => stopListening());
  heard = [];
}

// The page's own scripts, run as the editor runs them: in its document, beside a bridge that records what they send.
export function openInEditor<Received = never, Sent = never>(page: string, keptState: unknown = undefined): PageInEditor<Received, Sent> {
  closeThePageBefore();
  const posted: Sent[] = [];
  let state = keptState;
  window.ideBridge = {
    post: (message) => posted.push(message as Sent),
    onMessage: (listener) => window.addEventListener('message', (event) => listener(event.data)),
    restore: () => state,
    remember: (next) => {
      state = next;
    },
  };
  document.documentElement.innerHTML = page.replace(STYLESHEET, '').replace(/^<!doctype html>\s*<html>/i, '').replace(/<\/html>\s*$/i, '');
  for (const [, script] of page.matchAll(SCRIPT)) new Function(script ?? '')();
  return { posted, kept: () => state, send: (message) => window.dispatchEvent(new MessageEvent('message', { data: message })) };
}
