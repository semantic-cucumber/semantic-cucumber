import { describe, expect, it } from 'vitest';
import { replayPosterOf, replayStepsOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-screen-view';

describe('the steps of the replay', () => {
  const scenario = {
    gherkin: [
      { text: 'Given Alice is on the catalog', role: 'context' },
      { text: 'When she adds two items', role: 'action' },
      { text: 'And she checks out', role: 'action' },
      {
        text: 'Then the stock is refreshed',
        role: 'outcome',
        systems: [
          { key: 'push:client', family: 'push' },
          { key: 'db:stock', family: 'database' },
        ],
      },
      { text: 'Then the order is stored', role: 'outcome', systems: [{ key: 'db:orders', family: 'database' }] },
      { text: 'Then the cart reads empty', role: 'outcome' },
      { text: 'Then a pickup is booked', role: 'outcome', systems: [{ key: 'push:carrier', family: 'push' }] },
    ],
  };
  const frames = [
    { step: 0, moment: 'gesture' },
    { step: 1, moment: 'gesture' },
    { step: 1, moment: 'gesture' },
    { step: 1, moment: 'settled' },
    { step: 2, moment: 'gesture' },
    { step: 5, moment: 'outcome' },
  ];
  const observed = [
    { system: 'push:client:stockLevelsUpdated', samples: ['levels'] },
    { system: 'push:client:cartUpdated', samples: ['cart'] },
    { system: 'push:client:stockLevelsUpdated', samples: ['again'] },
  ];

  it('counts the frames of each step, hangs what the page sent on the gesture before, unfolds a step of several gestures', () => {
    expect(replayStepsOf(scenario, frames, observed)).toEqual({
      steps: [
        { keyword: 'Given', role: 'context', text: 'Given Alice is on the catalog', frames: 1, offScreen: false, clickable: true, gestures: [] },
        { keyword: 'When', role: 'action', text: 'When she adds two items', frames: 3, offScreen: false, clickable: true, gestures: [1, 2] },
        { keyword: 'And', role: 'action', text: 'And she checks out', frames: 1, offScreen: false, clickable: true, gestures: [] },
        {
          keyword: 'Then',
          role: 'outcome',
          text: 'Then the stock is refreshed',
          frames: 0,
          sent: {
            frame: 4,
            messages: [
              { message: 'stockLevelsUpdated', channel: 'push:client' },
              { message: 'cartUpdated', channel: 'push:client' },
            ],
          },
          offScreen: false,
          clickable: true,
          gestures: [],
        },
        { keyword: 'And', role: 'outcome', text: 'Then the order is stored', frames: 0, offScreen: true, clickable: false, gestures: [] },
        { keyword: 'And', role: 'outcome', text: 'Then the cart reads empty', frames: 1, offScreen: false, clickable: true, gestures: [] },
        { keyword: 'And', role: 'outcome', text: 'Then a pickup is booked', frames: 0, offScreen: true, clickable: false, gestures: [] },
      ],
      sendsAtFrame: {
        4: [
          { message: 'stockLevelsUpdated', channel: 'push:client' },
          { message: 'cartUpdated', channel: 'push:client' },
        ],
      },
    });
  });

  // A sign-in prepares the actor, as a Given would: its gestures belong to no step, nor does what the page sent then.
  it('counts no gesture of a sign-in in the step it was played in, nor hangs on it what the page sent', () => {
    const signingIn = {
      gherkin: [
        { text: 'When Ada saves her notes', role: 'action' },
        { text: 'Then the stock is refreshed', role: 'outcome', systems: [{ key: 'push:client', family: 'push' }] },
      ],
    };
    const signInFirst = [
      { step: 0, moment: 'gesture', signingIn: 'Ada' },
      { step: 0, moment: 'gesture', signingIn: 'Ada' },
      { step: 0, moment: 'gesture' },
    ];

    expect(replayStepsOf(signingIn, signInFirst, observed).steps[0]).toEqual({
      keyword: 'When',
      role: 'action',
      text: 'When Ada saves her notes',
      frames: 1,
      offScreen: false,
      clickable: true,
      gestures: [],
    });
    expect(replayStepsOf(signingIn, signInFirst.slice(0, 2), observed).steps).toEqual([
      { keyword: 'When', role: 'action', text: 'When Ada saves her notes', frames: 0, offScreen: false, clickable: false, gestures: [] },
      { keyword: 'Then', role: 'outcome', text: 'Then the stock is refreshed', frames: 0, offScreen: true, clickable: false, gestures: [] },
    ]);
  });

  it('leaves a Then off screen when no gesture comes before it', () => {
    const early = { gherkin: [{ text: 'Then the stock is refreshed', role: 'outcome', systems: [{ key: 'push:client', family: 'push' }] }] };
    expect(replayStepsOf(early, [], observed)).toEqual({
      steps: [
        { keyword: 'Then', role: 'outcome', text: 'Then the stock is refreshed', frames: 0, offScreen: true, clickable: false, gestures: [] },
      ],
      sendsAtFrame: {},
    });
  });

  it('lists each step under the keyword its feature writes, a Given after the Background staying a Given', () => {
    const written = {
      line: 12,
      gherkin: [
        { text: 'Alice is a customer', line: 9, keyword: 'Given', role: 'context' },
        { text: 'inventory can release the stock', line: 13, keyword: 'Given', role: 'context' },
        { text: 'Alice cancels the order', line: 14, keyword: 'When', role: 'action' },
        { text: 'the order is cancelled', line: 15, keyword: 'Mais', role: 'outcome' },
      ],
    };

    expect(replayStepsOf(written, [], []).steps.map((step) => step.keyword)).toEqual(['Given', 'Given', 'When', 'Mais']);
  });

  it('titles the poster by the feature and the scenario', () => {
    expect([
      replayPosterOf({ feature: 'features/storefront/checkout.feature', label: 'checks out a cart', scenario: 'Checks out <n> items' }),
      replayPosterOf({ feature: 'checkout.feature.md', scenario: 'checks out' }),
      replayPosterOf({}),
    ]).toEqual([
      { feature: 'checkout', title: 'checks out a cart' },
      { feature: 'checkout.feature.md', title: 'checks out' },
      { feature: '', title: '' },
    ]);
  });
});
