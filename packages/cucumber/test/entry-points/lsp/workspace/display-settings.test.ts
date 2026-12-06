import { describe, expect, it } from 'vitest';
import { readDisplaySettings } from '../../../../src/entry-points/lsp/workspace/display-settings';

describe('the display settings a client gives', () => {
  it('show everything not turned off', () => {
    expect(readDisplaySettings(undefined)('code.siblingLens')).toBe(true);
    expect(readDisplaySettings({ code: { siblingLens: true } })('code.siblingLens')).toBe(true);
  });

  it('read a setting nested as a section, or flat as a settings file writes it', () => {
    expect(readDisplaySettings({ code: { siblingLens: false } })('code.siblingLens')).toBe(false);
    expect(readDisplaySettings({ 'code.siblingLens': false })('code.siblingLens')).toBe(false);
    expect(readDisplaySettings({ dimPlainSteps: false })('dimPlainSteps')).toBe(false);
  });
});
