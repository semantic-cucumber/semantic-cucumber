import { describe, expect, it } from 'vitest';
import { pageCrossingOf } from '../../../../../../src/report/pages/run-report/front/pages/page-crossing';

const action = (name: string, touched: boolean, useCases: string[] = []) => ({ role: 'button', name, copies: 1, touched, useCases });
const labelOf = (shown: { readonly name: string }) => `button ${shown.name}`;
const none = { touched: 0, total: 0 };
const uncounted = { declared: none, undeclared: none };

describe('what a page shows of the use cases crossing it', () => {
  it('says nothing of a page the run did not measure', () => {
    expect(pageCrossingOf(undefined, labelOf)).toBeNull();
  });

  it('names the use cases that cross the page', () => {
    const crossing = pageCrossingOf({ ...uncounted, useCases: ['Place the order', 'Remove a line'], actions: [action('Check out', true, ['Place the order'])] }, labelOf);

    expect(crossing?.useCases).toEqual({ label: { key: 'front.pageCrossing.crossedBy' }, names: ['Place the order', 'Remove a line'] });
  });

  it('says no use case crosses a page only gestures touched', () => {
    expect(pageCrossingOf({ ...uncounted, useCases: [], actions: [] }, labelOf)?.useCases).toEqual({ label: { key: 'front.pageCrossing.noUseCase' }, names: [] });
  });

  // Two leads, not scores: an action only gestures touched may be a use case not declared yet.
  it('lists the actions only gestures outside a use case touched', () => {
    const crossing = pageCrossingOf({ ...uncounted, useCases: ['Place the order'], actions: [action('Check out', true, ['Place the order']), action('Quantity', true)] }, labelOf);

    expect(crossing?.outsideOnly).toEqual({ label: { key: 'front.pageCrossing.outsideOnly', params: { count: 1 } }, actions: ['button Quantity'] });
  });

  it('lists the actions never touched on a page a use case crosses, a lead to an intention forgotten', () => {
    const crossing = pageCrossingOf({ ...uncounted, useCases: ['Place the order'], actions: [action('Coupon', false), action('Check out', true, ['Place the order'])] }, labelOf);

    expect(crossing?.untouched).toEqual({ label: { key: 'front.pageCrossing.untouched', params: { count: 1 } }, actions: ['button Coupon'] });
  });

  it('reads a run recorded before the crossing as one no use case crossed', () => {
    const recordedBefore = { ...uncounted, actions: [{ role: 'button', name: 'Coupon', copies: 1, touched: true }] };

    expect(pageCrossingOf(recordedBefore, labelOf)).toEqual({
      useCases: { label: { key: 'front.pageCrossing.noUseCase' }, names: [] },
      counts: [],
      outsideOnly: { label: { key: 'front.pageCrossing.outsideOnly', params: { count: 1 } }, actions: ['button Coupon'] },
      untouched: null,
      seenOnlyDisabled: null,
      outsideScopes: null,
      inShadow: null,
    });
  });

  it('shows the two counts of the page, the declared actions and the others', () => {
    const counted = { useCases: [], actions: [], declared: { touched: 1, total: 1 }, undeclared: { touched: 0, total: 2 } };

    expect(pageCrossingOf(counted, labelOf)?.counts).toEqual([
      { text: { key: 'front.page.declaredTouched', params: { touched: 1, total: 1 } }, hint: { key: 'front.page.declaredTouchedHint' } },
      { text: { key: 'front.page.undeclaredTouched', params: { touched: 0, total: 2 } }, hint: { key: 'front.page.estimatedHint' } },
    ]);
  });

  it('lists the actions seen only disabled, which no count holds, saying why the report cannot track them', () => {
    const crossing = pageCrossingOf({ ...uncounted, useCases: [], actions: [] }, labelOf, { seenOnlyDisabled: [{ role: 'button', name: 'Download the archive' }] });

    expect(crossing?.seenOnlyDisabled).toEqual({
      label: { key: 'front.pageCrossing.seenOnlyDisabled', params: { count: 1 } },
      hint: { key: 'front.pageCrossing.seenOnlyDisabledHint' },
      actions: ['button Download the archive'],
    });
  });

  it('lists what the screen showed outside every scope, saying which a declaration designates, with how to have them counted', () => {
    const outside = [
      { role: 'button', name: 'Accept cookies', declared: false },
      { role: 'button', name: 'Save', declared: true },
    ];

    expect(pageCrossingOf({ ...uncounted, useCases: [], actions: [] }, labelOf, { outsideScopes: outside })?.outsideScopes).toEqual({
      label: { key: 'front.pageCrossing.outsideScopes', params: { count: 2 } },
      invitation: { key: 'front.pageCrossing.outsideScopesInvitation' },
      actions: [
        { label: 'button Accept cookies', declared: null },
        { label: 'button Save', declared: { key: 'front.pageCrossing.declared' } },
      ],
    });
  });

  it('shows what stands outside every scope on a page whose scope held no action, saying nothing of its use cases', () => {
    const crossing = pageCrossingOf(undefined, labelOf, { outsideScopes: [{ role: 'button', name: 'Accept cookies', declared: false }] });

    expect(crossing).toMatchObject({ counts: [], useCases: null, outsideScopes: { actions: [{ label: 'button Accept cookies', declared: null }] } });
  });

  it('says how many actions the page shows in web components, which its counts leave out', () => {
    expect(pageCrossingOf({ ...uncounted, useCases: [], actions: [] }, labelOf, { inShadow: 2 })?.inShadow).toEqual({ key: 'front.actions.inShadow', params: { count: 2 } });
  });

  it('shows neither list when there is nothing to list', () => {
    expect(pageCrossingOf({ ...uncounted, useCases: [], actions: [] }, labelOf)).toMatchObject({ counts: [], seenOnlyDisabled: null, outsideScopes: null, inShadow: null });
  });

  it('leaves the untouched actions of a page no use case crosses to the coverage, which already counts them', () => {
    expect(pageCrossingOf({ ...uncounted, useCases: [], actions: [action('Coupon', false)] }, labelOf)?.untouched).toBeNull();
  });
});
