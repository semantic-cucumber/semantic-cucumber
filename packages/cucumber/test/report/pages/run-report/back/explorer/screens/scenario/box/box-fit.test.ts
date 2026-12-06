import { describe, expect, it } from 'vitest';
import { cardsBeyond, fitScale } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-fit';

describe('a Box wider than its frame', () => {
  it('counts the cards that go past the right edge, even partly', () => {
    expect(cardsBeyond([{ left: 0, right: 200 }, { left: 1387, right: 1519 }, { left: 1300, right: 1400 }], 1394)).toBe(2);
  });

  it('counts none when every card is in view', () => {
    expect(cardsBeyond([{ left: 0, right: 1394 }], 1394)).toBe(0);
  });

  it('scales the Box down to its frame, never up', () => {
    expect(fitScale(1823, 1394)).toBe(0.76);
    expect(fitScale(800, 1394)).toBe(1);
  });
});
