import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { servedPageDocumentOf, type ServedPage } from '../../../../../src/report/pages/shared/frame/ServedPageDocument';

const page: ServedPage = {
  locale: 'fr',
  title: 'Shop & co <beta> · Semantic Cucumber',
  style: '.desk { color: red; }',
  rail: '<aside class="rail" id="rail">the projects</aside>',
  frameBar: '<header class="frame-bar">Shop</header>',
  desk: { screen: 'desk', id: 'desk', class: 'desk', written: '<p class="drawn">drawn by Node</p>', view: { name: '</script><b>' } },
};

function documentOf(served: ServedPage): Document {
  const window = new Window({ settings: { disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, disableCSSFileLoading: true } });
  return new window.DOMParser().parseFromString(servedPageDocumentOf(served), 'text/html') as unknown as Document;
}

const childOf = (parent: Element, selector: string) => Array.from(parent.children).find((child) => child.matches(selector));

describe('the document of a page the server serves', () => {
  it('starts as an HTML5 document in the language of the page', () => {
    const html = servedPageDocumentOf(page);

    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(documentOf(page).documentElement.lang).toBe('fr');
  });

  it('carries the title as text, whatever characters it holds', () => {
    expect(documentOf(page).title).toBe('Shop & co <beta> · Semantic Cucumber');
  });

  it('holds the style of the page and the icon of the library in its head', () => {
    const head = documentOf(page).head;

    expect(head.querySelector('style')?.textContent).toContain('.desk { color: red; }');
    expect(head.querySelector('link[rel="icon"]')?.getAttribute('href')).toMatch(/^data:image\/svg\+xml,/);
    expect(head.querySelector('meta[charset]')?.getAttribute('charset')).toBe('utf-8');
    expect(head.querySelector('meta[name="viewport"]')?.getAttribute('content')).toBe('width=device-width, initial-scale=1');
  });

  it('frames the desk with the rail, then the bar above it', () => {
    const shell = documentOf(page).querySelector('.shell')!;

    expect(shell.firstElementChild?.id).toBe('rail');
    const main = childOf(shell, '.frame-main')!;
    expect(main.firstElementChild?.className).toBe('frame-bar');
    expect(childOf(main, 'main.desk')).toBeDefined();
  });

  it('puts the desk straight beside the rail on a page without the bar', () => {
    const { frameBar: _, ...withoutBar } = page;
    const shell = documentOf(withoutBar).querySelector('.shell')!;

    expect(shell.querySelector('.frame-main, .frame-bar')).toBeNull();
    expect(childOf(shell, 'main.desk')).toBeDefined();
  });

  it('writes the desk as Node drew it, named for the screen that takes it over in the language of the page', () => {
    const desk = documentOf(page).querySelector<HTMLElement>('main.desk')!;

    expect(desk.id).toBe('desk');
    expect(desk.dataset.screen).toBe('desk');
    expect(desk.dataset.screenLocale).toBe('fr');
    expect(desk.hasAttribute('data-screen-model')).toBe(false);
    expect(desk.querySelector('p.drawn')?.textContent).toBe('drawn by Node');
  });

  it('embeds the view the screen is taken over from, beside the desk, no character of it closing its script', () => {
    const html = servedPageDocumentOf(page);
    const script = documentOf(page).querySelector<HTMLScriptElement>('script[data-view]')!;

    expect(script.id).toBe('deskView');
    expect(script.type).toBe('application/json');
    expect(script.previousElementSibling?.matches('main.desk')).toBe(true);
    expect(JSON.parse(script.textContent!)).toEqual({ name: '</script><b>' });
    expect(html).not.toContain('</script><b>');
  });

  it('embeds no view for a desk whose screen carries its own', () => {
    const { view: _, ...desk } = page.desk;

    expect(documentOf({ ...page, desk }).querySelector('script[data-view]')).toBeNull();
  });

  it('ends with the scripts that follow the server, the last one saying in the language of the page that it waits for it', () => {
    const body = documentOf(page).body;
    const afterShell = Array.from(body.children).slice(Array.from(body.children).findIndex((child) => child.classList.contains('shell')) + 1);

    expect(afterShell.length).toBeGreaterThan(1);
    expect(afterShell.every((child) => child.tagName === 'SCRIPT')).toBe(true);
    expect(body.lastElementChild?.textContent).toContain('en attente de son retour');
  });
});
