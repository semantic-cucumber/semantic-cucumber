import { escapeHtml } from '../../../../../../../../support/html-escape';


/** A rectangle of the stage, in the stage's own units. */
interface Placed {
  readonly l: number;
  readonly t: number;
  readonly r: number;
  readonly b: number;
  readonly cx: number;
  readonly cy: number;
}

const MARKERS =
  '<defs><marker id="uch" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--muted)"/></marker><marker id="uchd" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--danger)"/></marker></defs>';

const curveH = (x1: number, y1: number, x2: number, y2: number): string => {
  const mx = (x1 + x2) / 2;
  return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
};

const curveV = (x1: number, y1: number, x2: number, y2: number): string => {
  const my = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
};

/** Where an element stands in the stage, measured on screen and drawn back in the stage's own units. */
function measurer(stage: HTMLElement): ((element: Element) => Placed) | null {
  const sr = stage.getBoundingClientRect();
  if (sr.width < 10) return null;
  // A Box fitted to its frame is zoomed: what is measured on screen is drawn back in the stage's own units.
  const k = stage.offsetWidth ? sr.width / stage.offsetWidth : 1;
  return (element) => {
    const r = element.getBoundingClientRect();
    return {
      l: (r.left - sr.left) / k,
      t: (r.top - sr.top) / k,
      r: (r.right - sr.left) / k,
      b: (r.bottom - sr.top) / k,
      cx: ((r.left + r.right) / 2 - sr.left) / k,
      cy: ((r.top + r.bottom) / 2 - sr.top) / k,
    };
  };
}

function childOf(stage: HTMLElement, matches: (child: Element) => boolean): Element | null {
  return Array.from(stage.children).find(matches) ?? null;
}

/** A tear across a wire at a seam: the border between two services the event crosses, two artefacts apart. */
const tearMark = (x: number, y: number): string =>
  `<path d="M${x} ${y - 15} L${x - 4} ${y - 11} L${x + 4} ${y - 6} L${x - 4} ${y - 1} L${x + 4} ${y + 4} L${x - 4} ${y + 9} L${x} ${y + 15}" fill="none" stroke="var(--muted)" stroke-width="1.8" stroke-linejoin="round"/>`;

/** The wires of the actor's box to the core: one for an event, which answers nobody; a request and its answer for an actor. */
function triggerWires(actorBox: Placed, core: Placed, event: boolean): string {
  if (event) return `<path class="wire wire-req" d="${curveV(actorBox.cx, actorBox.b, core.cx, core.t)}" marker-end="url(#uch)"/>`;
  return (
    `<path class="wire wire-req" d="${curveV(actorBox.cx - 18, actorBox.b, core.cx - 18, core.t)}" marker-end="url(#uch)"/>` +
    `<path class="wire wire-res" d="${curveV(core.cx + 18, core.t, actorBox.cx + 18, actorBox.b)}" marker-end="url(#uch)"/>`
  );
}

/**
 * The wires of a Box, drawn over its stage: each input to the core, the core to each output, the actor to the core,
 * and the lanes towards the other services torn at their seams. A zoomed Box inside a lane draws its own.
 */
export function drawWires(stage: HTMLElement, authorQuestion: string): void {
  const svg = childOf(stage, (child) => child.id === 'ucWires');
  const coreElement = childOf(stage, (child) => child.id === 'ucCore');
  if (svg === null || coreElement === null) return;
  const rel = measurer(stage);
  if (rel === null) return;
  const c = rel(coreElement);
  const own = (element: Element) => !element.closest('.uc-inline');
  const question = (x: number, y: number) =>
    `<g class="wire-question" role="button" tabindex="0" aria-label="${escapeHtml(authorQuestion)}" transform="translate(${x} ${y})"><title>${escapeHtml(authorQuestion)}</title><circle r="8"/><text text-anchor="middle" dy="4">?</text></g>`;
  let paths = '';
  Array.from(stage.querySelectorAll('.uc-in .uc-card'))
    .filter(own)
    .forEach((tile) => {
      const r = rel(tile);
      const down = tile.classList.contains('uc-card-down');
      paths += `<path class="${down ? 'wire wire-down' : 'wire wire-in'}" d="${curveH(r.r, r.cy, c.l, c.cy)}" marker-end="url(#${down ? 'uchd' : 'uch'})"/>`;
    });
  Array.from(stage.querySelectorAll('.uc-out .uc-card'))
    .filter(own)
    .forEach((tile) => {
      const r = rel(tile);
      const { wire, fail, asksWho } = outputWireOf(tile);
      paths += `<path class="${wire}" d="${curveH(c.r, c.cy, r.l, r.cy)}" marker-end="url(#${fail ? 'uchd' : 'uch'})"/>`;
      if (asksWho) paths += question((c.r + r.l) / 2, (c.cy + r.cy) / 2);
    });
  const actorBox = Array.from(stage.querySelectorAll('.uc-actorbox')).find(own);
  if (actorBox) {
    const a = rel(actorBox);
    paths += triggerWires(a, c, actorBox.classList.contains('uc-actorbox-event'));
    const http = stage.querySelector<HTMLElement>('#ucHttp');
    if (http) {
      http.style.left = `${(c.cx + 18 + a.cx + 18) / 2}px`;
      http.style.top = `${(c.t + a.b) / 2}px`;
    }
  }
  const outputEvent = stage.querySelector('.uc-out .uc-card.fam-evt');
  stage.querySelectorAll('.uc-xs:not([hidden]) .uc-xflow').forEach((flow) => {
    const cards = Array.from(flow.querySelectorAll('.uc-xcard'));
    if (!cards.length) return;
    if (outputEvent) {
      const a = rel(outputEvent);
      const b = rel(cards[0]!);
      paths += `<path class="wire-xs" d="${curveH(a.r, a.cy, b.l, b.cy)}" marker-end="url(#uch)"/>` + tearMark((a.r + b.l) / 2, (a.cy + b.cy) / 2);
    }
    for (let i = 0; i < cards.length - 1; i++) {
      const p = rel(cards[i]!);
      const q = rel(cards[i + 1]!);
      paths += `<path class="wire-xs" d="${curveH(p.r, p.cy, q.l, q.cy)}" marker-end="url(#uch)"/>`;
    }
  });
  const trigger = stage.querySelector('.uc-actorbox');
  stage.querySelectorAll('.uc-xu:not([hidden]) .uc-xflow').forEach((flow) => {
    const cards = Array.from(flow.querySelectorAll('.uc-xcard'));
    if (!cards.length) return;
    for (let i = 0; i < cards.length - 1; i++) {
      const p = rel(cards[i]!);
      const q = rel(cards[i + 1]!);
      paths += `<path class="wire-xs" d="${curveH(p.r, p.cy, q.l, q.cy)}" marker-end="url(#uch)"/>`;
    }
    if (trigger) {
      const last = rel(cards[cards.length - 1]!);
      const t = rel(trigger);
      paths += `<path class="wire-xs" d="${curveH(last.r, last.cy, t.l, t.cy)}" marker-end="url(#uch)"/>` + tearMark((last.r + t.l) / 2, (last.cy + t.cy) / 2);
    }
  });
  paths += returnWires(stage, rel, c);
  svg.innerHTML = `${MARKERS}${paths}`;
  // A zoomed Box has its own columns: the host leaves them out, and their wires are drawn apart.
  stage.ownerDocument.querySelectorAll<HTMLElement>('.uc-stage-inline').forEach(drawInlineWires);
}

/**
 * The wires of a Box zoomed inside a lane: inputs, outputs and the trigger, within its own stage. They use the host's
 * markers: a `url(#id)` resolves in the whole document.
 */
function drawInlineWires(stage: HTMLElement): void {
  const svg = childOf(stage, (child) => child.classList.contains('uc-wires-inline'));
  const coreElement = childOf(stage, (child) => child.classList.contains('uc-core'));
  if (svg === null || coreElement === null) return;
  const rel = measurer(stage);
  if (rel === null) return;
  const c = rel(coreElement);
  let paths = '';
  stage.querySelectorAll('.uc-in .uc-card').forEach((tile) => {
    const r = rel(tile);
    const down = tile.classList.contains('uc-card-down');
    paths += `<path class="wire ${down ? 'wire-down' : 'wire-in'}" d="${curveH(r.r, r.cy, c.l, c.cy)}" marker-end="url(#${down ? 'uchd' : 'uch'})"/>`;
  });
  stage.querySelectorAll('.uc-out .uc-card').forEach((tile) => {
    const r = rel(tile);
    const fail = tile.classList.contains('uc-card-fail') || tile.classList.contains('uc-card-down');
    const faded = tile.classList.contains('uc-card-absent') || tile.classList.contains('uc-card-np');
    paths += `<path class="wire ${fail ? 'wire-down' : faded ? 'wire-absent' : 'wire-out'}" d="${curveH(c.r, c.cy, r.l, r.cy)}" marker-end="url(#${fail ? 'uchd' : 'uch'})"/>`;
  });
  const actorBox = stage.querySelector('.uc-actorbox');
  if (actorBox) paths += triggerWires(rel(actorBox), c, actorBox.classList.contains('uc-actorbox-event'));
  paths += returnWires(stage, rel, c);
  svg.innerHTML = paths;
}

/**
 * What comes back from an output to the use case: out of the output's right side, around the outputs and under the
 * Box, into the core's left side, where the inputs come in. The lowest output takes the innermost lane: no wire crosses
 * another. Its label sits on the lane, under the core.
 */
function returnWires(stage: HTMLElement, rel: (element: Element) => Placed, core: Placed): string {
  const labels = Array.from(stage.querySelectorAll<HTMLElement>(':scope > .uc-return'));
  const lowest = Math.max(core.b, ...Array.from(stage.querySelectorAll(':scope > .uc-side')).map((side) => rel(side).b));
  const rightmost = Math.max(core.r, ...Array.from(stage.querySelectorAll(':scope > .uc-out .uc-card')).map((tile) => rel(tile).r));
  const leaving = labels
    .map((label) => ({ label, tile: outputTileOf(stage, label) }))
    .filter((each): each is { label: HTMLElement; tile: Element } => each.tile !== null)
    .map((each) => ({ ...each, from: rel(each.tile) }))
    .sort((a, b) => b.from.cy - a.from.cy);
  return leaving
    .map(({ label, from }, rank) => {
      const right = rightmost + 16 + rank * 16;
      const lane = lowest + 22 + rank * 26;
      const left = core.l - 34 - rank * 16;
      const entry = Math.min(core.b - 10, core.cy + 18 - rank * 14);
      const down = label.classList.contains('uc-return-down');
      label.style.left = `${(left + right) / 2}px`;
      label.style.top = `${lane}px`;
      return `<path class="wire ${down ? 'wire-down' : 'wire-res'}" d="${laneThrough(from, right, lane, left, entry, core.l)}" marker-end="url(#${down ? 'uchd' : 'uch'})"/>`;
    })
    .join('');
}

function outputTileOf(stage: HTMLElement, label: HTMLElement): Element | null {
  const { returnSystem, returnKey } = label.dataset;
  return (
    Array.from(stage.querySelectorAll(':scope > .uc-out .uc-card')).find(
      (tile) => tile.getAttribute('data-system') === returnSystem && (returnKey === undefined || tile.getAttribute('data-key') === returnKey),
    ) ?? null
  );
}

function laneThrough(from: Placed, right: number, lane: number, left: number, entry: number, coreLeft: number): string {
  const r = 8;
  return (
    `M${from.r} ${from.cy} L${right - r} ${from.cy} Q${right} ${from.cy} ${right} ${from.cy + r} ` +
    `L${right} ${lane - r} Q${right} ${lane} ${right - r} ${lane} L${left + r} ${lane} Q${left} ${lane} ${left} ${lane - r} ` +
    `L${left} ${entry + r} Q${left} ${entry} ${left + r} ${entry} L${coreLeft} ${entry}`
  );
}

/** Another handler of the event may have written what a reaction tile shows: its wire asks who did. */
function outputWireOf(tile: Element): { readonly wire: string; readonly fail: boolean; readonly asksWho: boolean } {
  const has = (state: string) => tile.classList.contains(state);
  const fail = has('uc-card-fail') || has('uc-card-down');
  const asksWho = has('uc-card-other');
  const wire = fail ? 'wire wire-down' : has('uc-card-absent') || has('uc-card-np') ? 'wire wire-absent' : asksWho || has('uc-card-notmig') || has('uc-card-unplayed') ? 'wire wire-other' : 'wire wire-out';
  return { wire, fail, asksWho };
}

/** The note on other handlers of the event, brought into view: the question on a wire points at it. */
export function noteForward(document: Document): void {
  const note = document.querySelector<HTMLElement>('#exploreScenario .uc-restricted') || document.querySelector<HTMLElement>('.uc-restricted');
  if (!note) return;
  note.classList.add('uc-restricted-on');
  if (note.scrollIntoView) note.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  setTimeout(() => note.classList.remove('uc-restricted-on'), 2400);
}
