import { describe, expect, it } from 'vitest';
import { scopeOwnerOf } from '../../../../../../src/model/judgements/project/coverage/placement/scope-owner';
import type { CoveragePage } from '../../../../../../src/model/judgements/project/coverage/action-coverage';

const page = (route: string, roots: string[], regions: CoveragePage['regions'] = []): CoveragePage => ({ kind: 'page', route, scope: { roots }, targets: [], regions });
const layout = (roots: string[], regions: CoveragePage['regions'] = []): CoveragePage => ({ kind: 'layout', scope: { roots }, targets: [], regions });
const removal = { key: 'removal', kind: 'DIALOG', serialized: { kind: 'role' as const, role: 'dialog', name: 'Remove the line' } };

describe('the page or layout an element seen belongs to', () => {
  const STOREFRONT = [page('/cart', ['main'], [removal]), page('/orders', ['main']), page('/orders/:orderId', ['main']), layout(['header', '.promo'])];

  it('is the one whose scope holds it nearest, among the page on screen and the layout', () => {
    expect(scopeOwnerOf('/cart', { scopes: { main: 2 } }, STOREFRONT)).toBe('/cart');
    expect(scopeOwnerOf('/cart', { scopes: { header: 3 } }, STOREFRONT)).toBe('*');
  });

  it('is the page on screen, never a page of a parent route shown in the same root instead of it', () => {
    expect(scopeOwnerOf('/orders/:orderId', { scopes: { main: 2 } }, STOREFRONT)).toBe('/orders/:orderId');
  });

  it('is never a page not on screen, whatever root it is shown in', () => {
    expect(scopeOwnerOf('/cart', { scopes: { main: 2 } }, [page('/cart', ['#cart']), page('/orders', ['main']), layout(['header'])])).toBeUndefined();
  });

  it('is a page of a parent route shown around the page on screen, for what stands in it alone', () => {
    const ACCOUNT = [page('/account', ['.account']), page('/account/orders', ['.account-tab']), layout(['header'])];

    expect(scopeOwnerOf('/account/orders', { scopes: { '.account-tab': 2, '.account': 4 } }, ACCOUNT)).toBe('/account/orders');
    expect(scopeOwnerOf('/account/orders', { scopes: { '.account': 2 } }, ACCOUNT)).toBe('/account');
  });

  it('is the layout for its roots over a page shown on the whole screen, the page for the rest', () => {
    const SIGN_IN = [{ kind: 'page' as const, route: '/sign-in', scope: { wholeScreen: true as const }, targets: [], regions: [] }, layout(['header'])];

    expect(scopeOwnerOf('/sign-in', { scopes: { header: 1 } }, SIGN_IN)).toBe('*');
    expect(scopeOwnerOf('/sign-in', { scopes: {} }, SIGN_IN)).toBe('/sign-in');
  });

  // Two selectors finding the same element escape the refusal at loading: the page is the more precise of the two.
  it('is the page on screen when its root and one of the layout are the same element', () => {
    expect(scopeOwnerOf('/cart', { scopes: { main: 0, '#content': 0 } }, [page('/cart', ['main']), layout(['#content'])])).toBe('/cart');
  });

  describe('for what shows outside every scope', () => {
    const inRemoval = { scopes: {}, overlay: { role: 'dialog', name: 'Remove the line' } };

    it('is the page that declares by its name the dialog it stands in, whatever stands between', () => {
      expect(scopeOwnerOf('/cart', inRemoval, STOREFRONT)).toBe('/cart');
      const inItsToolbar = { ...inRemoval, container: 'toolbar « Choices »' };
      expect(scopeOwnerOf('/cart', inItsToolbar, STOREFRONT)).toBe('/cart');
    });

    it('is the page or layout that declares by CSS the dialog or the trigger of the menu it stands in', () => {
      const confirm = { key: 'confirm', kind: 'DIALOG', serialized: { kind: 'css' as const, value: '.confirm' } };
      const account = { key: 'account', kind: 'MENU', serialized: { kind: 'testId' as const, value: 'account' } };
      const pages = [page('/cart', ['main'], [confirm]), layout(['header'], [account])];

      expect(scopeOwnerOf('/cart', { scopes: {}, inside: ['.confirm'] }, pages)).toBe('/cart');
      expect(scopeOwnerOf('/cart', { scopes: {}, inside: ['[data-testid="account"]'] }, pages)).toBe('*');
    });

    it('is the layout for the entries of a menu it declares by the name of its button', () => {
      const account = { key: 'account', kind: 'MENU', serialized: { kind: 'role' as const, role: 'button', name: 'Your account' } };
      const entry = { scopes: {}, overlay: { role: 'menu', name: '', trigger: { role: 'button', name: 'Your account' } } };

      expect(scopeOwnerOf('/cart', entry, [page('/cart', ['main']), layout(['header'], [account])])).toBe('*');
    });

    it('is nobody when no page on screen nor the layout declares its overlay', () => {
      expect(scopeOwnerOf('/cart', { scopes: {} }, STOREFRONT)).toBeUndefined();
      expect(scopeOwnerOf('/orders', inRemoval, STOREFRONT)).toBeUndefined();
    });
  });
});
