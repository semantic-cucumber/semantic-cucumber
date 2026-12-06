import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runWordsOf } from '../../../../../src/report/pages/project/console/run-console-view';
import { backfillAfter, BACKFILL_OFFERED, type BackfillEvent, type BackfillState } from '../../../../../src/report/pages/project/backfill/backfill-state';

const words = runWordsOf(createTranslator(CATALOGS.en, 'en'));
const played = (events: readonly BackfillEvent[]): BackfillState => events.reduce((state, event) => backfillAfter(state, event, words), BACKFILL_OFFERED);

describe('the rebuilding of a project’s past, as its home follows it', () => {
  it('is offered, its button ready', () => {
    expect(BACKFILL_OFFERED).toEqual({ disabled: false, following: false, said: null, goHidden: false, running: false, failed: false, reload: false });
  });

  it('asked, holds its button until the server answers, then follows the rebuilding it says', () => {
    const asked = played([{ kind: 'ask' }]);
    const running = backfillAfter(asked, { kind: 'status', status: { state: 'running', done: 2, total: 9 } }, words);

    expect(asked).toMatchObject({ disabled: true, following: false });
    expect(running).toMatchObject({
      following: true,
      goHidden: true,
      running: true,
      failed: false,
      said: { kind: 'running', text: 'Rebuilding the past from git… 2 / 9 commits' },
    });
  });

  it('says a rebuilding that failed, with its reason or without', () => {
    expect(
      played([
        { kind: 'status', status: { state: 'running', done: 1, total: 2 } },
        { kind: 'status', status: { state: 'failed', reason: 'no git' } },
      ]),
    ).toMatchObject({
      following: false,
      goHidden: true,
      running: false,
      failed: true,
      said: { kind: 'failed' },
    });
  });

  it('comes back with the past drawn once done, and leaves a page that has nothing to follow as it is', () => {
    expect(played([{ kind: 'status', status: { state: 'done' } }]).reload).toBe(true);
    expect(played([{ kind: 'status', status: { state: 'idle' } }])).toEqual({ ...BACKFILL_OFFERED, following: false });
  });
});
