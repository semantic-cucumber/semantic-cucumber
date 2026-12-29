import { expect, it, vi } from 'vitest';

import { dispatchTo } from '../src/scripts/message-dispatch';

it('follows the messages a page knows, and lets pass one a newer IDE sends', () => {
  const show = vi.fn();
  const follow = dispatchTo<{ type: 'show' }>({ show });

  follow({ type: 'renamed' } as never);
  expect(show).not.toHaveBeenCalled();

  follow({ type: 'show' });
  expect(show).toHaveBeenCalledOnce();
});
