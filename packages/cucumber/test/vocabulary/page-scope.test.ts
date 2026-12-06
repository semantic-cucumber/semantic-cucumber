import { describe, expect, it } from 'vitest';
import { nonCssSyntaxIn, pageScopeRefusal, scopeSelectorRefusal, WHOLE_SCREEN } from '../../src/vocabulary/page-scope';

describe('the scope a page declares', () => {
  it('is admitted as one CSS selector or one test id', () => {
    expect(pageScopeRefusal({ kind: 'css', value: 'main' })).toBeUndefined();
    expect(pageScopeRefusal({ kind: 'testId', value: 'cart-page' })).toBeUndefined();
  });

  it('is admitted as a list of them, the several roots of a layout', () => {
    expect(pageScopeRefusal([{ kind: 'css', value: 'header' }, { kind: 'testId', value: 'toaster' }])).toBeUndefined();
  });

  it('is admitted as the whole screen, said on purpose', () => {
    expect(pageScopeRefusal(WHOLE_SCREEN)).toBeUndefined();
  });

  it('is refused when absent', () => {
    expect(pageScopeRefusal(undefined)).toEqual({ reason: 'absent' });
  });

  // An empty list would put nothing in the page: every element seen on it would be out of its scope.
  it('is refused as an empty list', () => {
    expect(pageScopeRefusal([])).toEqual({ reason: 'empty' });
  });

  // The browser tells which declared container holds an element only for a CSS selector or a test id.
  it('is refused when found by a role, a label or a text', () => {
    expect(pageScopeRefusal({ kind: 'role', role: 'main' })).toEqual({ reason: 'notCss', kind: 'role' });
    expect(pageScopeRefusal({ kind: 'label', value: 'Cart' })).toEqual({ reason: 'notCss', kind: 'label' });
    expect(pageScopeRefusal([{ kind: 'css', value: 'header' }, { kind: 'text', value: 'Cart' }])).toEqual({ reason: 'notCss', kind: 'text' });
  });

  // A blank selector finds nothing: every element of the page would be out of its scope.
  it('is refused when its selector or its test id is blank', () => {
    expect(pageScopeRefusal({ kind: 'css', value: '  ' })).toEqual({ reason: 'blank' });
    expect(pageScopeRefusal({ kind: 'testId', value: '' })).toEqual({ reason: 'blank' });
  });

  // A project in JavaScript escapes the types: what it writes may be no locator at all.
  it('is refused when a root is no locator', () => {
    expect(pageScopeRefusal('main')).toEqual({ reason: 'notLocator' });
    expect(pageScopeRefusal([null])).toEqual({ reason: 'notLocator' });
    expect(pageScopeRefusal([WHOLE_SCREEN])).toEqual({ reason: 'notLocator' });
  });

  it('is refused when narrowed by another element or by what it holds', () => {
    expect(pageScopeRefusal({ kind: 'css', value: 'main', within: { kind: 'css', value: '#app' } })).toEqual({ reason: 'narrowed' });
    expect(pageScopeRefusal({ kind: 'css', value: 'main', has: [{ select: 'h1', text: 'Cart' }] })).toEqual({ reason: 'narrowed' });
  });

  // In the page, a selector the browser does not understand would be taken as holding every element.
  it('is refused when its CSS uses a syntax only a test engine understands', () => {
    expect(pageScopeRefusal({ kind: 'css', value: 'main >> .cart' })).toEqual({ reason: 'notBrowserCss', syntax: '>>' });
  });
});

describe('the syntax of a selector that is no CSS', () => {
  it('finds nothing in a selector the browser understands', () => {
    expect(nonCssSyntaxIn('main')).toBeUndefined();
    expect(nonCssSyntaxIn('app-cart-page > section.lines')).toBeUndefined();
    expect(nonCssSyntaxIn('[data-testid="cart"]')).toBeUndefined();
    expect(nonCssSyntaxIn('section:has(> h1):not(.hidden)')).toBeUndefined();
    expect(nonCssSyntaxIn('li:is(.line, .total):nth-child(2)')).toBeUndefined();
  });

  it('finds the chaining of engines', () => {
    expect(nonCssSyntaxIn('main >> .cart')).toBe('>>');
  });

  it('finds an engine named in front', () => {
    expect(nonCssSyntaxIn('text=Cart')).toBe('text=');
    expect(nonCssSyntaxIn('css=main')).toBe('css=');
    expect(nonCssSyntaxIn('xpath=//main')).toBe('xpath=');
    expect(nonCssSyntaxIn('internal:role=main')).toBe('internal:role=');
    expect(nonCssSyntaxIn('id=cart')).toBe('id=');
    expect(nonCssSyntaxIn('role=main')).toBe('role=');
    expect(nonCssSyntaxIn('nth=0')).toBe('nth=');
    expect(nonCssSyntaxIn('_react=Cart')).toBe('_react=');
    expect(nonCssSyntaxIn('data-test-id=cart')).toBe('data-test-id=');
    expect(nonCssSyntaxIn('css:light=main')).toBe('css:light=');
    expect(nonCssSyntaxIn('*css=main')).toBe('*css=');
    expect(nonCssSyntaxIn('//main')).toBe('//');
    expect(nonCssSyntaxIn('(//main)[1]')).toBe('//');
    expect(nonCssSyntaxIn('..')).toBe('..');
  });

  it('finds the pseudo-classes of a test engine', () => {
    expect(nonCssSyntaxIn('section:has-text("Cart")')).toBe(':has-text(');
    expect(nonCssSyntaxIn('button:text("Pay")')).toBe(':text(');
    expect(nonCssSyntaxIn('button:text-is("Pay")')).toBe(':text-is(');
    expect(nonCssSyntaxIn('button:text-matches("Pay")')).toBe(':text-matches(');
    expect(nonCssSyntaxIn('main:visible')).toBe(':visible');
    expect(nonCssSyntaxIn(':nth-match(li, 2)')).toBe(':nth-match(');
    expect(nonCssSyntaxIn('input:right-of(label)')).toBe(':right-of(');
    expect(nonCssSyntaxIn('input:near(label)')).toBe(':near(');
    expect(nonCssSyntaxIn('input:left-of(label)')).toBe(':left-of(');
    expect(nonCssSyntaxIn('input:above(label)')).toBe(':above(');
    expect(nonCssSyntaxIn('input:below(label)')).toBe(':below(');
    expect(nonCssSyntaxIn('main:light(.cart)')).toBe(':light(');
  });

  // An escaped character is part of a name: a utility class such as md:visible is written .md\:visible.
  it('reads no syntax in an escaped character', () => {
    expect(nonCssSyntaxIn('.md\\:visible')).toBeUndefined();
  });

  it('reads no syntax in the value of an attribute, quoted or not', () => {
    expect(nonCssSyntaxIn('[data-step=internal:]')).toBeUndefined();
  });

  // A quoted value is data: what it holds says nothing of the syntax around it.
  it('reads no syntax inside a quoted value', () => {
    expect(nonCssSyntaxIn('[title="a >> b"]')).toBeUndefined();
    expect(nonCssSyntaxIn("[data-label='text=Cart']")).toBeUndefined();
  });
});

describe('the selector of a scope as its author types it', () => {
  it('is admitted when the browser understands it', () => {
    expect(scopeSelectorRefusal('app-cart-page')).toBeUndefined();
  });

  it('is refused when blank', () => {
    expect(scopeSelectorRefusal('  ')).toEqual({ reason: 'blank' });
  });

  it('is refused when it uses a syntax only a test engine understands', () => {
    expect(scopeSelectorRefusal('main >> .cart')).toEqual({ reason: 'notBrowserCss', syntax: '>>' });
  });
});
