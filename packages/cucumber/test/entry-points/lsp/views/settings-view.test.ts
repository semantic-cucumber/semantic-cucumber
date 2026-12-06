import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SettingsView } from '../../../../src/entry-points/lsp/protocol';
import { openSession, type LspSession } from '../lsp-session';

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
});

afterAll(async () => {
  await session.shutdown();
});

describe('the page of the display settings', () => {
  it('lists every setting the server reads, by where it shows, each with what it shows', async () => {
    const view = await session.request<SettingsView>('semanticCucumber/settings', {});

    expect(view.sections.map((section) => [section.title, section.settings.length])).toEqual([
      ['In feature files', 11],
      ['In step definitions and semantics', 4],
    ]);
    expect(view.sections[0]?.settings[0]).toEqual({
      key: 'featureFiles.useCaseLens',
      title: 'Use case lens',
      description: 'Above each scenario, the use case it tests, its routes and its cases.',
      example: '▶ Take a stock alert back · DELETE /stock-alerts/:alertId',
    });
  });

  it('offers ready-made sets, each saying which settings it turns on', async () => {
    const view = await session.request<SettingsView>('semanticCucumber/settings', {});
    const minimal = view.presets.find((preset) => preset.id === 'minimal');

    expect(view.presets.map((preset) => preset.id)).toEqual(['minimal', 'standard', 'everything']);
    expect(minimal).toEqual({ id: 'minimal', title: 'Minimal', description: 'Navigation and problems only: nothing drawn over the text.', shown: ['featureFiles.undefinedSteps', 'featureFiles.runFindings', 'featureFiles.severalActs'] });
    expect(view.presets.find((preset) => preset.id === 'everything')?.shown).toHaveLength(15);
  });
});
