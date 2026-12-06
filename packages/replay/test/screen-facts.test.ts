// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { SCREEN_FACTS_SOURCE } from '../src/screen-facts';

type ScreenFacts = (root: Document, visible: (element: Element) => boolean, scopes?: readonly string[]) => { scopeRoots: string[]; inShadow?: number };
const screenFacts = new Function(`return (${SCREEN_FACTS_SOURCE})`)() as ScreenFacts;
const shown = (element: Element) => !element.hasAttribute('data-invisible');

/** A host whose open shadow root holds `html`. */
function withShadow(host: Element, html: string): ShadowRoot {
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = html;
  return root;
}

describe('what the capture tells of a screen beside its actions', () => {
  it('names the roots of the declared scopes the screen holds, and not those it does not', () => {
    document.body.innerHTML = `<header></header><main class="notes-board"><button>Pin</button></main>`;

    expect(screenFacts(document, shown, ['header', '.note-board', 'main']).scopeRoots).toEqual(['header', 'main']);
  });

  it('holds a root the page cannot read for absent', () => {
    document.body.innerHTML = `<main></main>`;

    expect(screenFacts(document, shown, ['main', 'main >> nth=0']).scopeRoots).toEqual(['main']);
  });

  it('names no root when the pages declare no scope', () => {
    document.body.innerHTML = `<main></main>`;

    expect(screenFacts(document, shown)).toEqual({ scopeRoots: [] });
  });

  it('counts the actions shown in open shadow roots, those of a component inside another included', () => {
    document.body.innerHTML = `<button>Plain</button><shop-rating></shop-rating>`;
    const rating = withShadow(document.querySelector('shop-rating')!, `<button>Rate five</button><a href="/help">Help</a><shop-star></shop-star>`);
    withShadow(rating.querySelector('shop-star')!, `<button>Star</button>`);

    expect(screenFacts(document, shown).inShadow).toBe(3);
  });

  it('leaves out of that count what the component does not show, hidden itself or through its host', () => {
    document.body.innerHTML = `<shop-rating></shop-rating><shop-menu aria-hidden="true"></shop-menu>`;
    withShadow(document.querySelector('shop-rating')!, `<button>Rate five</button><button data-invisible>Rate zero</button><div aria-hidden="true"><button>Decoration</button></div>`);
    withShadow(document.querySelector('shop-menu')!, `<button>Open</button>`);

    expect(screenFacts(document, shown).inShadow).toBe(1);
  });

  it('says nothing of shadow roots on a screen that shows no action in one', () => {
    document.body.innerHTML = `<button>Plain</button><shop-rating></shop-rating>`;
    withShadow(document.querySelector('shop-rating')!, `<p>Thank you</p>`);

    expect(screenFacts(document, shown)).toEqual({ scopeRoots: [] });
  });
});
