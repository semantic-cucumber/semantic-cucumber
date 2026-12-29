import { describe, expect, it } from 'vitest';

import { loadingIndicator, loadingPage } from '../src/loading-html';
import { TEST_HOST } from './test-host';

describe('what a view shows while the server answers', () => {
  it('is a spinner with its words, announced to screen readers', () => {
    const indicator = loadingIndicator('Loading <the Box>…');

    expect(indicator).toContain('role="status"');
    expect(indicator).toContain('<span class="spinner"></span>');
    expect(indicator).toContain('Loading &#60;the Box&#62;…');
  });

  it('is a whole page for a panel opened before its view', () => {
    const page = loadingPage(TEST_HOST, 'Loading…');

    expect(page).toContain(loadingIndicator('Loading…'));
  });
});
