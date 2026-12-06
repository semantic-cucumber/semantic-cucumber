// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { linkStepsToNodes } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/step-links';

function lineOf(keys: readonly string[]): string {
  return `<div class="gk-line" data-systems="${encodeURIComponent(JSON.stringify(keys))}"></div>`;
}

function tileOf(system: string, key?: string): string {
  return `<div class="uc-card" data-system="${system}"${key === undefined ? '' : ` data-key="${key}"`}></div>`;
}

/** A step that removes from a table and reads its whole database by a callback, as a `.removedFrom` then a `.holdsIn`. */
function deletionScene() {
  document.body.innerHTML = `
    <div id="script">
      ${lineOf(['db:orders.order.removed', 'db:orders'])}
      ${lineOf(['db:orders.lines.removed', 'db:orders'])}
    </div>
    <div id="box">
      ${tileOf('db:orders.order / db:orders.order.created')}
      ${tileOf('db:orders.lines / db:orders.lines.created')}
      ${tileOf('db:orders', 'db:orders.order.removed')}
      ${tileOf('db:orders', 'db:orders.lines.removed')}
    </div>`;
  linkStepsToNodes(document.querySelector('#script')!, document.querySelector('#box')!, null);
  const [orderStep, linesStep] = Array.from(document.querySelectorAll<HTMLElement>('.gk-line'));
  const [, , orderRemoved, linesRemoved] = Array.from(document.querySelectorAll<HTMLElement>('.uc-card'));
  const lit = () => Array.from(document.querySelectorAll('.lit')).map((element) => element.getAttribute('data-key') ?? (element.classList.contains('gk-line') ? 'line' : element.getAttribute('data-system')));
  return { orderStep: orderStep!, linesStep: linesStep!, orderRemoved: orderRemoved!, linesRemoved: linesRemoved!, lit };
}

describe('the link between a step and the nodes of the Box', () => {
  it('lights only the table a step removes from, not every table of the database it also reads', () => {
    const scene = deletionScene();

    scene.linesStep.dispatchEvent(new MouseEvent('mouseenter'));

    expect(scene.lit()).toEqual(['line', 'db:orders.lines.removed']);
  });

  it('lights from a tile only the steps that touch its own table', () => {
    const scene = deletionScene();

    scene.orderRemoved.dispatchEvent(new MouseEvent('mouseenter'));

    expect(scene.lit()).toEqual(['line', 'db:orders.order.removed']);
    expect(scene.orderStep.classList.contains('lit')).toBe(true);
  });

  it('still lights the whole database from a step that only reads it', () => {
    document.body.innerHTML = `<div id="script">${lineOf(['db:orders'])}</div><div id="box">${tileOf('db:orders', 'db:orders.lines.removed')}${tileOf('db:orders', 'db:orders.order.removed')}</div>`;
    linkStepsToNodes(document.querySelector('#script')!, document.querySelector('#box')!, null);

    document.querySelector('.gk-line')!.dispatchEvent(new MouseEvent('mouseenter'));

    expect(document.querySelectorAll('.uc-card.lit')).toHaveLength(2);
  });
});
