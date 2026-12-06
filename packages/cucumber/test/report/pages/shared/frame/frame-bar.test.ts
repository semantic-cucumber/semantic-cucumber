import { describe, expect, it } from 'vitest';
import { frameBar, frameTitle } from '../../../../../src/report/pages/shared/frame/frame-bar';

describe('the frame of a page beside the rail', () => {
  // The application is said by the rail beside it: a crumb in front of the name only said it twice.
  it('titles the bar with what the page shows alone, leading to its page', () => {
    expect(frameTitle({ name: 'inventory', href: '/projects/inventory/home' })).toBe('<a class="frame-title" href="/projects/inventory/home">inventory</a>');
  });

  it('names a project it cannot lead to without a link, and leaves the bar of a page about nothing in particular empty', () => {
    expect(frameTitle({ name: 'shop' })).toBe('<span class="frame-title">shop</span>');
    expect(frameBar()).toBe('<header class="frame-bar"></header>');
  });
});
