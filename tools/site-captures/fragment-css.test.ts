import { describe, expect, it } from 'vitest';

import { isDocumentRule, matchableSelector, NEVER_MATCHES, rescopeDocumentRules } from './fragment-css';

describe('selecting the rules a fragment needs', () => {
  it('keeps a plain selector as it is', () => {
    expect(matchableSelector('.seq-hit rect')).toBe('.seq-hit rect');
  });

  it('drops the states a still page cannot show', () => {
    expect(matchableSelector('.seq-hit:hover .seq-lbl')).toBe('.seq-hit .seq-lbl');
    expect(matchableSelector('.uc-dlg-x:focus-visible')).toBe('.uc-dlg-x');
  });

  it('drops the boxes the browser generates', () => {
    expect(matchableSelector('.uc-dlg::backdrop')).toBe('.uc-dlg');
    expect(matchableSelector('.uc-card-absent::after')).toBe('.uc-card-absent');
  });

  it('matches nothing when only a generated box was named', () => {
    expect(matchableSelector('::backdrop')).toBe(NEVER_MATCHES);
  });

  it('keeps the structural pseudo-classes, which a still page does match', () => {
    expect(matchableSelector('.req + .req:not(:first-child)')).toBe('.req + .req:not(:first-child)');
  });
});

describe('moving the page-wide rules into a shadow root', () => {
  it('gives the root variables to the host', () => {
    expect(rescopeDocumentRules(':root { --brand: #1f4d34; }')).toBe(':host { --brand: #1f4d34; }');
  });

  it('gives the body font and line height to the host, as the report wrote them', () => {
    expect(rescopeDocumentRules('body { line-height: 1.5; }')).toBe(':host { line-height: 1.5; }');
  });

  it('leaves a rule that only mentions body further down alone', () => {
    expect(rescopeDocumentRules('.body { color: red; }')).toBe('.body { color: red; }');
  });

  it('tells the page-wide rules from the others', () => {
    expect(isDocumentRule('body')).toBe(true);
    expect(isDocumentRule(':root')).toBe(true);
    expect(isDocumentRule('.uc-stage')).toBe(false);
  });
});
