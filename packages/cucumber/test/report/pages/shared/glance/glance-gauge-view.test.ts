import { describe, expect, it } from 'vitest';
import { glanceTrendOf } from '../../../../../src/report/pages/shared/glance/glance-gauge-view';
import { inEnglish, inLanguage } from '../../run-report/back/home/in-english';

const day = (at: Date) => `day ${at.toISOString().slice(0, 10)}`;
const saidOfMove = (change: number) =>
  (inEnglish(glanceTrendOf('cases', { gauges: { cases: { values: [1, 2], change } } }, 'en', day)) as { said: string }).said;

describe('the move a gauge says over two weeks', () => {
  it('says a move of a single point as one, a rise signed', () => {
    expect([saidOfMove(1), saidOfMove(-1)]).toEqual(['+1 pt in 2 weeks', '−1 pt in 2 weeks']);
  });

  it('says a gauge that did not move as unchanged', () => {
    expect(saidOfMove(0)).toBe('Unchanged in 2 weeks');
  });
});

describe("the move a gauge says, in the reader's language", () => {
  it('writes a tenth of a point as the language writes a decimal, a fall signed with a minus', () => {
    const saidIn = (change: number) => (inLanguage(glanceTrendOf('cases', { gauges: { cases: { values: [1, 2], change } } }, 'fr', day), 'fr') as { said: string }).said;

    expect([saidIn(12.5), saidIn(-5.1)]).toEqual(['+12,5 pts en 2 semaines', '−5,1 pts en 2 semaines']);
  });
});
