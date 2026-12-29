const NOT_A_HANDLE = 'a, button, input, textarea, [data-step], [data-item], [data-observe]';

interface Grab {
  readonly across: Element;
  readonly down: Element;
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
}

function scrollerOf(node: Element, across: boolean): Element {
  for (let at: Element | null = node; at && at !== document.body; at = at.parentElement) {
    const style = getComputedStyle(at);
    const scrolls = across ? /auto|scroll/.test(style.overflowX) && at.scrollWidth > at.clientWidth : /auto|scroll/.test(style.overflowY) && at.scrollHeight > at.clientHeight;
    if (scrolls) return at;
  }
  return document.scrollingElement!;
}

function grabOf(event: MouseEvent): Grab | undefined {
  if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(NOT_A_HANDLE) !== null) return undefined;
  const viewport = event.target.closest('.viewport');
  if (viewport === null) return undefined;
  const across = scrollerOf(viewport, true);
  const down = scrollerOf(viewport, false);
  return { across, down, x: event.clientX, y: event.clientY, left: across.scrollLeft, top: down.scrollTop };
}

export function scrollBoxByHand(): void {
  let grab: Grab | undefined;
  document.addEventListener('mousedown', (event) => {
    grab = grabOf(event);
    if (grab === undefined) return;
    document.body.classList.add('panning');
    event.preventDefault();
  });
  document.addEventListener('mousemove', (event) => {
    if (!grab) return;
    grab.across.scrollLeft = grab.left - (event.clientX - grab.x);
    grab.down.scrollTop = grab.top - (event.clientY - grab.y);
  });
  document.addEventListener('mouseup', () => {
    grab = undefined;
    document.body.classList.remove('panning');
  });
}
