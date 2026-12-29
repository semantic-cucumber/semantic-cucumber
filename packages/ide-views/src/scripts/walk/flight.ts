import { element } from '../dom-element';

const WIDEST_FLIGHT_START = 160;
const LONGEST_GHOST = 40;

export interface Flight {
  readonly from: Point;
  readonly label: string;
}

export interface Landing {
  readonly box: DOMRect;
  readonly word?: Range;
}

interface Point {
  readonly left: number;
  readonly top: number;
}

function centreOf(box: DOMRect): Point {
  return { left: box.left + Math.min(box.width, WIDEST_FLIGHT_START) / 2, top: box.top + box.height / 2 };
}

export function flightFrom(from: Element | undefined, label: string | undefined): Flight | undefined {
  if (from === undefined || !label) return undefined;
  return { from: centreOf(from.getBoundingClientRect()), label: label.length > LONGEST_GHOST ? label.slice(0, LONGEST_GHOST - 2) + '…' : label };
}

// A value is written quoted, where a key of the same name is not: the quoted one is the answer's.
function wordStart(text: string, label: string): number {
  const quoted = ["'" + label + "'", '"' + label + '"'].map((form) => text.indexOf(form)).find((at) => at >= 0);
  return quoted === undefined ? text.indexOf(label) : quoted + 1;
}

// On the word the answer wrote when the line holds it, else where the line's code starts.
export function landingOf(line: HTMLElement, label: string): Landing {
  const text = line.firstChild;
  if (!text) return { box: line.getBoundingClientRect() };
  const content = text.textContent ?? '';
  const found = wordStart(content, label);
  const start = found >= 0 ? found : Math.max(0, content.search(/\S/));
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, Math.min(content.length, start + (found >= 0 ? label.length : 1)));
  return { box: range.getBoundingClientRect(), ...(found >= 0 ? { word: range } : {}) };
}

export async function fly({ from, label }: Flight, line: HTMLElement): Promise<Landing> {
  line.scrollIntoView({ block: 'nearest' });
  const landing = landingOf(line, label);
  const to = centreOf(landing.box);
  const ghost = element('div', { class: 'ghost' }, label);
  document.body.append(ghost);
  ghost.style.left = from.left - ghost.offsetWidth / 2 + 'px';
  ghost.style.top = from.top - ghost.offsetHeight / 2 + 'px';
  const duration = Math.min(700, Math.max(300, Math.hypot(to.left - from.left, to.top - from.top) * 0.9));
  const path = [{ transform: 'translate(0, 0)' }, { transform: 'translate(' + (to.left - from.left) + 'px, ' + (to.top - from.top) + 'px)' }];
  await ghost.animate(path, { duration, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'forwards' }).finished;
  ghost.remove();
  return landing;
}

// The eye that followed the ghost finds where it landed: the word it wrote pulses, else its whole line.
export function pulse(landing: Landing, line: HTMLElement): void {
  if (landing.word) landing.word.surroundContents(element('mark', { class: 'landed' }));
  else line.classList.add('pulse');
}
