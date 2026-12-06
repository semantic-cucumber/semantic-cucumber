import { describe, expect, it } from 'vitest';
import { LiveEvents } from '../../../../../src/entry-points/cli/run/play/live-events';
import { fakeHost } from './fake-host';

describe('what a run tells the server that started it', () => {
  it('tells nothing to a terminal', () => {
    const host = fakeHost();

    LiveEvents.of(host).send('@@ENV@@{}');

    expect(host.told).toEqual([]);
  });

  it('tells each event, as it goes, to a run the served report started', () => {
    const host = fakeHost({ environment: { SEMANTIC_CUCUMBER_LIVE_SCENARIOS: '1' } });

    LiveEvents.of(host).send('@@ENV@@{}');

    expect(host.told).toEqual(['@@ENV@@{}']);
  });
});
