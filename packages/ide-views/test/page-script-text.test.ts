import { describe, expect, it } from 'vitest';

import { pageScriptVitePlugin } from '../build/page-script-text';

describe('the script a page carries inline', () => {
  it('is compiled from the module of its page', () => {
    expect(pageScriptVitePlugin.load('\0virtual:ide-views-script/actor')).toContain('data-command');
  });

  it('stops the build rather than leave a page without a script', () => {
    expect(() => pageScriptVitePlugin.load('\0virtual:ide-views-script/no-such-page')).toThrow();
  });
});
