// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { bindHistoryOpeners } from '../../../../../src/report/pages/shared/history/history-openers';

afterEach(() => {
  document.body.innerHTML = '';
});

function page(): { opened: (string | undefined)[]; unbind: () => void } {
  document.body.innerHTML = '<button id="historyOpen">History</button><div class="gauge" data-metric="cases" tabindex="0"></div><div class="gauge"></div>';
  const opened: (string | undefined)[] = [];
  return { opened, unbind: bindHistoryOpeners(document, (metric) => opened.push(metric)) };
}

const key = (element: Element, name: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

describe('what opens the History panel', () => {
  it('opens it on no measure from its button, on its measure from a gauge', () => {
    const { opened } = page();

    (document.getElementById('historyOpen') as HTMLElement).click();
    (document.querySelector('.gauge[data-metric]') as HTMLElement).click();

    expect(opened).toEqual([undefined, 'cases']);
  });

  it('lets a gauge open it from the keyboard, as a button would, its key kept from scrolling the page', () => {
    const { opened } = page();
    const gauge = document.querySelector('.gauge[data-metric]')!;

    const enterLeftToPage = key(gauge, 'Enter');
    key(gauge, ' ');
    key(gauge, 'a');

    expect(opened).toEqual(['cases', 'cases']);
    expect(enterLeftToPage).toBe(false);
  });

  it('leaves the keyboard of its button to the browser, which turns a key into the click that opens it', () => {
    const { opened } = page();

    key(document.getElementById('historyOpen')!, 'Enter');

    expect(opened).toEqual([]);
  });

  it('leaves a gauge without a measure alone', () => {
    const { opened } = page();

    (document.querySelector('.gauge:not([data-metric])') as HTMLElement).click();

    expect(opened).toEqual([]);
  });

  it('opens nothing once unbound', () => {
    const { opened, unbind } = page();

    unbind();
    (document.getElementById('historyOpen') as HTMLElement).click();
    key(document.querySelector('.gauge[data-metric]')!, 'Enter');

    expect(opened).toEqual([]);
  });
});
