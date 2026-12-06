import { describe, expect, it } from 'vitest';
import { severalActsNoticeOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/several-acts-notice';

describe('what stands in place of the Box of a scenario that plays several acts', () => {
  it('names its acts in the order written, says why there is no Box, and gives the remedy with its example', () => {
    const notice = severalActsNoticeOf({ playedActs: ['the customer cancels the order', 'the customer reads the order'] }, { sequence: true, replay: false });

    expect(notice).toEqual({
      title: { key: 'box.severalActs.title', params: { count: 2 } },
      acts: ['the customer cancels the order', 'the customer reads the order'],
      why: { key: 'box.severalActs.why' },
      remedy: { key: 'incomplete.explain.severalActs' },
      example: { bad: { key: 'incomplete.example.severalActs.bad' }, ok: { key: 'incomplete.example.severalActs.ok' } },
      views: ['sequence'],
    });
  });

  it('leads to the replay too when the run recorded one, and to nothing the run did not record', () => {
    expect(severalActsNoticeOf({ playedActs: ['a', 'b'] }, { sequence: true, replay: true })?.views).toEqual(['sequence', 'replay']);
    expect(severalActsNoticeOf({ playedActs: ['a', 'b'] }, { sequence: false, replay: false })?.views).toEqual([]);
  });

  it('stands in place of nothing for a scenario of one act', () => {
    expect(severalActsNoticeOf({}, { sequence: true, replay: false })).toBeNull();
  });
});
