// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { actorPage } from '../src/actor-page';
import type { LinkMessage } from '../src/messages/link-messages';
import { openInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page of the actor view', () => {
  it('asks the editor to run the command of the link clicked, by its index', () => {
    const editor = openInEditor<never, LinkMessage>(actorPage(TEST_HOST, '<a href="#" data-command="3">Place an order</a>'));

    document.querySelector<HTMLAnchorElement>('[data-command]')!.click();

    expect(editor.posted).toEqual([{ type: 'command', index: 3 }]);
  });

  it('sends nothing for a click outside a link', () => {
    const editor = openInEditor<never, LinkMessage>(actorPage(TEST_HOST, '<p>Customer</p>'));

    document.querySelector('p')!.click();

    expect(editor.posted).toEqual([]);
  });
});
