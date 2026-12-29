// @vitest-environment happy-dom
import { expect, it } from 'vitest';

import { actorPage } from '../src/actor-page';
import type { LinkMessage } from '../src/messages/link-messages';
import { openInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';

it('leaves a page deaf once another is opened, so that no test hears the page of the one before', () => {
  const page = actorPage(TEST_HOST, '<a href="#" data-command="3">Place an order</a>');
  const before = openInEditor<never, LinkMessage>(page);
  const after = openInEditor<never, LinkMessage>(page);

  document.querySelector('a')!.click();

  expect(before.posted).toEqual([]);
  expect(after.posted).toHaveLength(1);
});
