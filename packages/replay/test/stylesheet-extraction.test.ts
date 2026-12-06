import { describe, expect, it } from 'vitest';
import { extractStylesheets, linkServedStylesheets, stylesheetReferencesOf } from '../src/stylesheet-extraction';

const PAGE = 'http://localhost:4300/tasks';
const link = (cssText: string) => ({ type: 2, tagName: 'link', attributes: { rel: 'stylesheet', _cssText: cssText }, childNodes: [] });
const style = (cssText: string) => ({ type: 2, tagName: 'style', attributes: {}, childNodes: [{ type: 3, isStyle: true, textContent: cssText }] });
const page = (...childNodes: unknown[]) => ({ type: 0, childNodes: [{ type: 2, tagName: 'html', attributes: {}, childNodes }] });

/** A store that names each distinct text by its order of arrival. */
function memoryStore() {
  const texts: string[] = [];
  const store = (cssText: string): string => {
    if (!texts.includes(cssText)) texts.push(cssText);
    return `ab${texts.indexOf(cssText)}`;
  };
  return { store, texts };
}

describe('extractStylesheets', () => {
  it('replaces the text of an inlined stylesheet and of a style tag with a reference to the store', () => {
    const { store, texts } = memoryStore();
    const light = extractStylesheets(page(link('h1 { color: red }'), style('p { margin: 0 }')), PAGE, store);

    expect(JSON.stringify(light)).not.toContain('color: red');
    expect(stylesheetReferencesOf(light)).toEqual(['ab0', 'ab1']);
    expect(texts).toEqual(['h1 { color: red }', 'p { margin: 0 }']);
  });

  it('stores absolute addresses: the text kept apart no longer knows its page', () => {
    const { store, texts } = memoryStore();
    extractStylesheets(page(style('body { background: url(img/bg.png) }')), PAGE, store);
    expect(texts).toEqual(['body { background: url("http://localhost:4300/img/bg.png") }']);
  });

  it('leaves untouched what is not a stylesheet, and the original capture', () => {
    const { store } = memoryStore();
    const original = page({ type: 2, tagName: 'img', attributes: { src: '/logo.svg' }, childNodes: [] }, link('h1 {}'));
    const before = JSON.stringify(original);

    const light = extractStylesheets(original, PAGE, store) as { childNodes: { childNodes: unknown[] }[] };

    expect(light.childNodes[0]!.childNodes[0]).toEqual({ type: 2, tagName: 'img', attributes: { src: '/logo.svg' }, childNodes: [] });
    expect(JSON.stringify(original)).toBe(before);
  });

  it('returns each referenced stylesheet only once', () => {
    const { store } = memoryStore();
    const light = extractStylesheets(page(link('h1 {}'), link('h1 {}')), PAGE, store);
    expect(stylesheetReferencesOf(light)).toEqual(['ab0']);
  });

  it('sees no reference in a missing capture, like a blank page', () => {
    expect(stylesheetReferencesOf(null)).toEqual([]);
  });
});

describe('linkServedStylesheets', () => {
  const linkTo = (href: string) => ({ type: 2, tagName: 'link', attributes: { rel: 'stylesheet', href, _cssText: 'a { mask-image: ; }' }, childNodes: [] });
  const served = (url: string) => url === 'http://localhost:4300/styles.css';

  it('points the link to the received stylesheet rather than to its text read back from the CSSOM, which loses declarations', () => {
    const linked = linkServedStylesheets(page(linkTo('/styles.css')), PAGE, served);
    expect(JSON.stringify(linked)).not.toContain('_cssText');
    expect(JSON.stringify(linked)).toContain('"href":"/styles.css"');
  });

  it('keeps the inlined text of a stylesheet the tool did not receive, without its address: it is all there is', () => {
    const linked = linkServedStylesheets(page(linkTo('/other.css')), PAGE, served);
    expect(JSON.stringify(linked)).toContain('mask-image: ;');
    expect(JSON.stringify(linked)).not.toContain('other.css');
  });
});
