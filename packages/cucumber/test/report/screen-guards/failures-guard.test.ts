import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { oneStackFailing } from '../invariants/bench-models';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the failures view, reached as the tile of the last run leads to it.
process.env.TZ = 'UTC';

type Viewed = HTMLElement & { shownView?: unknown };

describe('the guard of the failures view: the page shows the screen, all of it, and nothing else', () => {
  it('holds on a run on one stack where two scenarios failed, opened from the tile of the last run', async () => {
    const guard = new ScreenGuard({ notText: [/\.href$/] });
    const { document, settle, close } = await openPage(servedPage(oneStackFailing(2).model as ReportModel));
    const part = document.getElementById('exploreFailures') as Viewed;

    document.querySelector<HTMLElement>('.hh-stat-run')?.click();
    // A browser tells a fragment followed by popstate; happy-dom moves the address and says nothing.
    const window = document.defaultView as unknown as Window & typeof globalThis;
    const address = window.location.hash;
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    await settle();
    guard.inspect('opened from the tile', part, part.shownView);
    const shown = !part.hidden;
    const rows = part.querySelectorAll('.fail-row').length;
    await close();

    expect({ address, shown, rows, verdict: guard.verdict() }).toEqual({ address: '#tab=explorer&explore=failures', shown: true, rows: 2, verdict: { misses: [], strays: [], unshown: [] } });
  }, 60_000);
});
