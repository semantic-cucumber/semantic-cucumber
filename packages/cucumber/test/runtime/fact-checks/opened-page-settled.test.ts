import { describe, expect, it } from 'vitest';
import { OpenedPageScreen } from '../../../src/runtime/fact-checks/opened-page-screen';
import type { AnyObservable } from '../../../src/runtime/observation/observation';

function tabKey() {
  let kept = 'absent';
  const system = { name: 'storage:tab', keptByTheBrowser: true, form: 'state', mark: async () => kept, since: async () => kept, read: async () => kept } as unknown as AnyObservable;
  return { system, write: (value: string) => void (kept = value) };
}

describe('what the browser keeps, measured from the page a use case opened', () => {
  it('is marked again once the page settled, so that what the page wrote while loading is not measured', async () => {
    const tab = tabKey();
    const opened = new OpenedPageScreen();
    opened.begin(new Map([[tab.system, 'absent']]));

    await opened.pageOpenedByTheAct();
    tab.write('seen while loading');
    await opened.pageSettled();
    await opened.gestureOnTheOpenedPage();

    expect(opened.markOf(tab.system)).toBe('seen while loading');
  });

  it('keeps its mark at a later gesture, which would erase what the gesture before it wrote', async () => {
    const tab = tabKey();
    const opened = new OpenedPageScreen();
    opened.begin(new Map([[tab.system, 'absent']]));

    await opened.pageOpenedByTheAct();
    await opened.pageSettled();
    await opened.gestureOnTheOpenedPage();
    tab.write('written by the gesture');
    await opened.pageSettled();

    expect(opened.markOf(tab.system)).toBe('absent');
  });
});
