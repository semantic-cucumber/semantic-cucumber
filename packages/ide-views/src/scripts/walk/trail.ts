import { element } from '../dom-element';
import { leave, type WalkSession } from './walk-session';

export function drawTrail(session: WalkSession): void {
  const { trail } = session.elements;
  const recap = session.state.recap ?? { lines: [] };
  trail.replaceChildren(
    ...recap.lines.map((line) =>
      element('button', { type: 'button', class: line.depth === 1 ? 'nested' : '', title: session.state.labels.changeAnswer, onclick: () => leave(session, { type: 'goto', index: line.index }) }, line.text),
    ),
  );
  if (recap.heading) trail.append(element('div', { class: 'part' }, recap.heading));
}
