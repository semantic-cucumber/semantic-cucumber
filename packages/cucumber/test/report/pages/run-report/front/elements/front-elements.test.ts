import { describe, expect, it } from 'vitest';
import {
  declaredItemOf,
  declaredUseOf,
  declaredViewOf,
  elementSheetOf,
  elementsLedeOf,
  elementsSearchCountOf,
  emptyFamilyOf,
  undeclaredUseOf,
  undeclaredViewOf,
} from '../../../../../../src/report/pages/run-report/front/elements/front-elements-view';
import { inEnglish } from '../../back/home/in-english';

describe('the head and the search of the elements', () => {
  it('counts the declared elements and those of the layout, an inventory without a measure', () => {
    expect(inEnglish([elementsLedeOf({ total: 12, shared: 3 }), elementsLedeOf({ total: 1, shared: 0 })])).toEqual([
      { declared: '12 elements declared', shared: '3 of them in the layout' },
      { declared: '1 element declared' },
    ]);
  });

  it('says of a declared action no screen showed that the tests never saw it, unless the run played a part of the suite', () => {
    const neverShown = { route: '/cart', key: 'checkOut', used: 0, neverShown: true as const };

    expect(
      inEnglish([
        declaredUseOf(neverShown, 'touch', { executed: true, ofAPart: false }),
        declaredUseOf(neverShown, 'touch', { executed: true, ofAPart: true }),
        declaredUseOf({ ...neverShown, landmarks: 1 }, 'touch', { executed: true, ofAPart: false }),
      ]),
    ).toEqual(['never seen on screen during the tests', 'not acted on by this run', 'used as a landmark by 1 scenario']);
  });

  it('says how many elements the search shows, and why a family is empty', () => {
    expect(
      inEnglish([
        elementsSearchCountOf('pay', 3, 14),
        elementsSearchCountOf('  ', 14, 14),
        elementsSearchCountOf('', 14, 14),
        emptyFamilyOf('read', ' total ', true, false),
        emptyFamilyOf('read', '', true, false),
        emptyFamilyOf('touch', '', false, false),
        emptyFamilyOf('undeclared', '', true, false),
        emptyFamilyOf('undeclared', '', false, false),
      ]),
    ).toEqual([
      '3 of 14',
      null,
      null,
      'No element holds “total”.',
      'No display region declared.',
      'No interaction element declared.',
      'Every action seen on screen is declared.',
      'Run the tests to see the actions on screen no declaration names.',
    ]);
  });
});

describe('a declared element', () => {
  it('says an element only waited for used as a landmark', () => {
    expect(inEnglish([declaredUseOf({ route: '/cart', key: 'checkOut', used: 0, landmarks: 2 }, 'touch', { executed: true, ofAPart: false })])).toEqual(['used as a landmark by 2 scenarios']);
  });

  const page = {
    regions: [{ key: 'basket', selector: '.basket' }],
    targets: [{ key: 'pay', locator: 'role=button[name="Pay"]' }],
    elements: [
      { key: 'basket', scenarios: ['k1', 'k2'], shot: { scenario: 'k1', frame: 2 } },
      { key: 'pay', scenarios: ['k2'] },
    ],
  };
  const cssOfLocator = (locator: string) => (locator.startsWith('role=') ? undefined : locator);
  // What the judgement of the use of an element gives, the same as the Pages tab.
  const scenariosOf = (element: { readonly key: string }) => ({ basket: ['k1', 'k2', 'k3'], pay: ['k2'], toast: ['k4'] })[element.key] ?? [];

  it('finds its selector, its locator and every scenario that reads or acts on it', () => {
    expect([
      declaredItemOf({ route: '/cart', key: 'basket', description: 'the basket', used: 2 }, page, 'read', 'SECTION', cssOfLocator, scenariosOf),
      declaredItemOf({ route: '/cart', key: 'pay', used: 1 }, page, 'touch', 'button', cssOfLocator, scenariosOf),
      declaredItemOf({ route: '*', key: 'toast' }, { regions: [{ key: 'toast', selector: '#toast' }] }, 'read', 'TOASTER', cssOfLocator, scenariosOf),
    ]).toEqual([
      {
        element: { route: '/cart', key: 'basket', description: 'the basket', used: 2 },
        family: 'read',
        type: 'SECTION',
        css: '.basket',
        shot: { scenario: 'k1', frame: 2 },
        locator: '.basket',
        region: true,
        scenarios: ['k1', 'k2', 'k3'],
      },
      {
        element: { route: '/cart', key: 'pay', used: 1 },
        family: 'touch',
        type: 'button',
        css: undefined,
        shot: undefined,
        locator: 'role=button[name="Pay"]',
        region: false,
        scenarios: ['k2'],
      },
      {
        element: { route: '*', key: 'toast' },
        family: 'read',
        type: 'TOASTER',
        css: '#toast',
        shot: undefined,
        locator: '#toast',
        region: true,
        scenarios: ['k4'],
      },
    ]);
  });

  it('says how much it is employed', () => {
    expect(
      inEnglish([
        declaredUseOf({ route: '/cart', key: 'basket', used: 2 }, 'read', { executed: true, ofAPart: false }),
        declaredUseOf({ route: '/cart', key: 'basket', used: 1 }, 'read', { executed: true, ofAPart: false }),
        declaredUseOf({ route: '/cart', key: 'basket' }, 'read', { executed: true, ofAPart: false }),
        declaredUseOf({ route: '/cart', key: 'pay', used: 0 }, 'touch', { executed: true, ofAPart: false }),
        declaredUseOf({ route: '/cart', key: 'pay', used: 3 }, 'touch', { executed: false, ofAPart: false }),
        declaredUseOf({ route: '/cart', key: 'siteActions', used: 1, onlyAbsent: true }, 'read', { executed: true, ofAPart: false }),
      ]),
    ).toEqual(['2 scenarios', '1 scenario', 'never read', 'never acted on', 'no run', '1 scenario, never seen present']);
  });

  it('says, after a part of the suite, of an element the run did not employ that this run did not, and lists no action undeclared', () => {
    const ofAPart = { executed: true, ofAPart: true };

    expect(
      inEnglish([
        declaredUseOf({ route: '/cart', key: 'basket' }, 'read', ofAPart),
        declaredUseOf({ route: '/cart', key: 'pay', used: 0 }, 'touch', ofAPart),
        declaredUseOf({ route: '/cart', key: 'basket', used: 2 }, 'read', ofAPart),
        emptyFamilyOf('undeclared', '', false, true),
        ...Object.values(elementsLedeOf({ total: 12, shared: 0 })),
      ]),
    ).toEqual(['not read by this run', 'not acted on by this run', '2 scenarios', 'The actions seen on screen that no declaration names are listed after a complete run.', '12 elements declared']);
  });
});

describe('an element seen on screen but not declared', () => {
  it('counts the labels of a stack touched, and the scenarios that touched one label', () => {
    const card = {
      name: 'Delete',
      type: 'button',
      route: '/orders',
      locator: 'role=button[name="Delete"]',
      description: 'row 1',
      declared: false,
      family: 'touch',
      scenarios: ['k1'],
    };
    expect(
      inEnglish([
        undeclaredUseOf(card),
        undeclaredUseOf({ ...card, scenarios: [] }),
        undeclaredUseOf({ ...card, scenarios: ['k1', 'k2'] }),
        undeclaredUseOf({ ...card, members: [{ scenarios: ['k1'] }, { scenarios: [] }, { scenarios: ['k2'] }] }),
        undeclaredUseOf({ ...card, members: [{ scenarios: ['k1'] }, { scenarios: ['k2'] }] }),
      ]),
    ).toEqual([
      { text: 'touched by 1 scenario', touched: true },
      { text: 'never touched', touched: false },
      { text: 'touched by 2 scenarios', touched: true },
      { text: '2/3 labels touched', touched: false },
      { text: '2/2 labels touched', touched: true },
    ]);
  });
});

describe('the sheet of an element', () => {
  const basket = {
    element: { route: '/cart', key: 'basket', description: 'the basket' },
    family: 'read',
    type: 'SECTION',
    css: '.basket',
    locator: '.basket',
    region: true,
    scenarios: ['k1'],
  };
  const deleteButton = { name: 'Delete', type: 'button', route: '*', locator: '', description: 'row 1', declared: false, family: 'touch', scenarios: [] };

  it('reads a declared element and an element only seen on screen alike', () => {
    expect([
      declaredViewOf(basket),
      undeclaredViewOf(deleteButton),
      declaredViewOf({ element: { route: '/cart', key: 'pay' }, family: 'touch', type: 'button', locator: '', region: false, scenarios: [], shot: { frame: 1 } }),
    ]).toEqual([
      {
        name: 'the basket',
        type: 'SECTION',
        route: '/cart',
        codes: ['basket', '.basket'],
        declared: true,
        touch: false,
        scenarios: ['k1'],
        shot: undefined,
        css: '.basket',
      },
      {
        name: 'Delete',
        type: 'button',
        route: '*',
        codes: [],
        note: 'row 1',
        declared: false,
        touch: true,
        scenarios: [],
        shot: undefined,
        css: undefined,
      },
      {
        name: 'pay',
        type: 'button',
        route: '/cart',
        codes: ['pay'],
        declared: true,
        touch: true,
        scenarios: [],
        shot: { frame: 1 },
        css: undefined,
      },
    ]);
  });

  it('heads its scenarios, says why it has no image, and places it among its neighbours', () => {
    const declared = declaredViewOf(basket);
    const undeclared = undeclaredViewOf(deleteButton);
    expect(
      inEnglish([
        elementSheetOf(declared, 0, 3, 1, { executed: true, ofAPart: false }, true),
        elementSheetOf(declared, 2, 3, 0, { executed: true, ofAPart: false }, false),
        elementSheetOf(undeclared, 1, 3, 0, { executed: true, ofAPart: false }, true),
        elementSheetOf(undeclared, 0, 1, 0, { executed: false, ofAPart: false }, true),
        elementSheetOf({ ...declared, route: undefined }, 1, 3, 2, { executed: true, ofAPart: false }, true),
        elementSheetOf(declared, 2, 3, 0, { executed: true, ofAPart: true }, false),
        elementSheetOf(undeclared, 1, 3, 0, { executed: true, ofAPart: true }, true),
      ]),
    ).toEqual([
      { toPage: true, heading: 'Used by', noImage: 'No image from the run shows this element', position: '1 / 3', first: true, last: false },
      { toPage: false, heading: 'No scenario reads it', noImage: 'No image from the run shows this element', position: '3 / 3', first: false, last: true },
      { toPage: false, heading: 'No scenario acts on it', noImage: 'No image from the run shows this element', position: '2 / 3', first: false, last: false },
      { toPage: false, heading: 'No run', noImage: 'No run: no capture', position: '1 / 1', first: true, last: true },
      { toPage: false, heading: 'Used by', noImage: 'No image from the run shows this element', position: '2 / 3', first: false, last: false },
      { toPage: false, heading: 'No scenario of this run reads it', noImage: 'No image from the run shows this element', position: '3 / 3', first: false, last: true },
      { toPage: false, heading: 'No scenario of this run acts on it', noImage: 'No image from the run shows this element', position: '2 / 3', first: false, last: false },
    ]);
  });
});
