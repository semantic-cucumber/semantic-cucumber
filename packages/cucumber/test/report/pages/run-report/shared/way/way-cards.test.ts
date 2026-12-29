import { describe, expect, it } from 'vitest';
import type { WayCoverage } from '../../../../../../src/model/judgements/project/coverage/way-coverage';
import { wayCardsOf, waysIntroOf } from '../../../../../../src/report/pages/run-report/shared/way/way-view';
import { inEnglish } from '../../back/home/in-english';

const run = (scenario: string, status?: 'passed' | 'failed' | 'skipped') => ({
  scenario,
  scenarioKey: `checkout.feature|${scenario}`,
  key: `checkout.feature|${scenario}`,
  ...(status ? { status } : {}),
});
const ways: WayCoverage[] = [
  {
    step: 'the customer (quickly )pays {amount} by {method}',
    ways: [
      { way: 'card', isDefault: true, runs: [run('pays', 'passed'), run('pays twice', 'failed'), run('pays later', 'passed')] },
      { way: 'transfer', isDefault: false, runs: [run('pays', 'passed'), run('pays twice', 'skipped')] },
      { way: 'voucher', isDefault: false, runs: [] },
    ],
  },
  {
    step: 'the cart is emptied',
    ways: [
      { way: 'by the button', isDefault: true, runs: [run('empties', 'passed')] },
      { way: 'by the menu', isDefault: false, runs: [run('empties', 'passed'), run('empties again', 'skipped')] },
    ],
  },
];
const played = (scenarios: number) => ({ scenarios: { total: scenarios } });
const nameOf = (key: string) => (key.endsWith('|pays') ? 'Pays an order' : undefined);

describe('the introduction of the ways of doing', () => {
  it('counts the runs through another way when the run has some', () => {
    expect(inEnglish([waysIntroOf({ ...played(11), total: 14, variants: 3 }, 12), waysIntroOf({ ...played(11), total: 11, variants: 0 }, 12), waysIntroOf({ ...played(11), total: 11 }, 12), waysIntroOf(null, 12)])).toEqual([
      ["A way of doing is another path to perform the same When step, with the same expected result: for example, opening the cart by its address or by the Cart tab of the menu, or going through the legacy endpoint of a use case rather than its new API. It is declared with .via in the definition of the When. The command semantic-cucumber run then replays it by itself in an existing scenario, with no new scenario to write.", '11 scenarios, 14 runs — 3 through another way.'],
      ["A way of doing is another path to perform the same When step, with the same expected result: for example, opening the cart by its address or by the Cart tab of the menu, or going through the legacy endpoint of a use case rather than its new API. It is declared with .via in the definition of the When. The command semantic-cucumber run then replays it by itself in an existing scenario, with no new scenario to write."],
      ["A way of doing is another path to perform the same When step, with the same expected result: for example, opening the cart by its address or by the Cart tab of the menu, or going through the legacy endpoint of a use case rather than its new API. It is declared with .via in the definition of the When. The command semantic-cucumber run then replays it by itself in an existing scenario, with no new scenario to write."],
      ["A way of doing is another path to perform the same When step, with the same expected result: for example, opening the cart by its address or by the Cart tab of the menu, or going through the legacy endpoint of a use case rather than its new API. It is declared with .via in the definition of the When. The command semantic-cucumber run then replays it by itself in an existing scenario, with no new scenario to write."],
    ]);
  });
});

describe('the introduction of the ways of doing, for a model frozen before its run counted its scenarios', () => {
  it('counts the scenarios of the suite, not the runs', () => {
    expect((inEnglish(waysIntroOf({ total: 14, variants: 3 }, 11)) as string[])[1]).toBe('11 scenarios, 14 runs — 3 through another way.');
  });
});

describe('the introduction of the ways of doing, for a run semantic-cucumber run did not play', () => {
  it('says that only the default way of each step was played', () => {
    expect((inEnglish(waysIntroOf({ ...played(11), total: 11, playedOutsideRun: true }, 12)) as string[])[1]).toBe(
      'This run was not played by semantic-cucumber run, so only the default way of each step was played.',
    );
  });
});

describe('the cards of the ways of doing', () => {
  it('reads each step, each way and how it ran', () => {
    expect(inEnglish(wayCardsOf(ways, true, nameOf))).toEqual([
      {
        step: 'the customer quickly pays ‹amount› by ‹method›',
        failing: true,
        ways: [
          {
            name: 'card',
            isDefault: true,
            dot: 'failed',
            count: '1/3 failing',
            countFails: true,
            runs: [{ key: 'checkout.feature|pays twice', way: '', status: 'failed', name: 'pays twice' }],
          },
          {
            name: 'transfer',
            isDefault: false,
            dot: 'passed',
            count: '2 scenarios',
            countFails: false,
            runs: [
              { key: 'checkout.feature|pays', way: 'transfer', status: 'passed', name: 'Pays an order' },
              { key: 'checkout.feature|pays twice', way: 'transfer', status: 'skipped', name: 'pays twice' },
            ],
          },
          { name: 'voucher', isDefault: false, dot: '', count: 'never played', countFails: true, runs: [] },
        ],
      },
      {
        step: 'the cart is emptied',
        failing: false,
        ways: [
          { name: 'by the button', isDefault: true, dot: 'passed', count: '1 scenario', countFails: false, runs: [] },
          {
            name: 'by the menu',
            isDefault: false,
            dot: 'passed',
            count: '2 scenarios',
            countFails: false,
            runs: [
              { key: 'checkout.feature|empties', way: 'by the menu', status: 'passed', name: 'empties' },
              { key: 'checkout.feature|empties again', way: 'by the menu', status: 'skipped', name: 'empties again' },
            ],
          },
        ],
      },
    ]);
  });

  // A variant is a copy of its scenario: skipped or undefined, it stopped before the way, which proved nothing.
  it('says never played a way whose variants all stopped before it, and never failing', () => {
    const stopped: WayCoverage[] = [
      { step: 'the cart is emptied', ways: [{ way: 'by the button', isDefault: true, runs: [run('empties', 'passed')] }, { way: 'by the menu', isDefault: false, runs: [run('empties', 'skipped')] }] },
    ];

    expect((inEnglish(wayCardsOf(stopped, true, nameOf)) as { failing: boolean; ways: { dot: string; count: string }[] }[]).map((card) => [card.failing, card.ways[1]])).toEqual([
      [false, expect.objectContaining({ dot: '', count: 'never played' })],
    ]);
  });

  it('says stopped by a refusal the way no run played through, without blaming the default one for a refusal wanted', () => {
    const cut = { ...run('empties', 'passed'), cutShort: true as const };
    const refused: WayCoverage[] = [{ step: 'the cart is emptied', ways: [{ way: 'by the button', isDefault: true, runs: [cut] }, { way: 'by the menu', isDefault: false, runs: [cut] }] }];

    expect((inEnglish(wayCardsOf(refused, true, nameOf)) as { ways: { count: string; countFails: boolean }[] }[])[0]?.ways.map((way) => [way.count, way.countFails])).toEqual([
      ['stopped by a refusal', false],
      ['stopped by a refusal', true],
    ]);
  });

  it('counts, for a way, the scenarios the run played through it, not those of the suite the run left out', () => {
    const partlyPlayed: WayCoverage[] = [
      { step: 'the cart is emptied', ways: [{ way: 'by the button', isDefault: true, runs: [run('empties', 'passed'), run('empties twice'), run('empties later')] }, { way: 'by the menu', isDefault: false, runs: [run('empties', 'passed')] }] },
    ];

    expect((inEnglish(wayCardsOf(partlyPlayed, true, nameOf)) as { ways: { count: string }[] }[]).map((card) => card.ways.map((way) => way.count))).toEqual([['1 scenario', '1 scenario']]);
  });

  it('says of a step the run left out that this run did not play it, without a reproach on any of its ways', () => {
    const leftOut: WayCoverage[] = [
      { step: 'the cart is emptied', ways: [{ way: 'by the button', isDefault: true, runs: [run('empties'), run('empties twice')] }, { way: 'by the menu', isDefault: false, runs: [] }] },
    ];

    expect(inEnglish(wayCardsOf(leftOut, true, nameOf))).toEqual([
      {
        step: 'the cart is emptied',
        failing: false,
        ways: [
          { name: 'by the button', isDefault: true, dot: '', count: 'not played by this run', countFails: false, runs: [] },
          { name: 'by the menu', isDefault: false, dot: '', count: 'not played by this run', countFails: false, runs: [] },
        ],
      },
    ]);
  });

  it('says what is left to play before any run', () => {
    expect((inEnglish(wayCardsOf(ways, false, nameOf)) as { ways: { count: string }[] }[]).map((card) => card.ways.map((way) => way.count))).toEqual([
      ['3 scenarios', 'to play', 'to play'],
      ['1 scenario', 'to play'],
    ]);
  });
});
