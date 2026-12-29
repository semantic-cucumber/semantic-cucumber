import { describe, expect, it } from 'vitest';
import type { SettingsView } from '@semantic-cucumber/cucumber/lsp-protocol';

import { presetValues, settingsState } from '../src/settings-state';

const VIEW: SettingsView = {
  sections: [
    {
      title: 'In feature files',
      settings: [
        { key: 'featureFiles.caseBadge', title: 'Case badge', description: 'The case it tests.', example: '✓ nominal' },
        { key: 'featureFiles.siblingHovers', title: 'Sibling steps in hovers', description: 'The other steps.', example: 'Sibling steps' },
      ],
    },
    { title: 'In step definitions and semantics', settings: [{ key: 'code.siblingLens', title: 'Siblings lens', description: 'Its siblings.', example: '3 siblings' }] },
  ],
  presets: [
    { id: 'minimal', title: 'Minimal', description: 'Problems only.', shown: [] },
    { id: 'standard', title: 'Standard', description: 'At a glance.', shown: ['featureFiles.caseBadge'] },
    { id: 'everything', title: 'Everything', description: 'All of it.', shown: ['featureFiles.caseBadge', 'featureFiles.siblingHovers', 'code.siblingLens'] },
  ],
};

const NODE = { key: 'node', title: 'Node', description: 'The Node.js executable.', value: '/opt/node22/bin/node', defaultValue: 'node', detected: 'Node v22.23.2' };

describe('the state of the settings panel', () => {
  const state = settingsState(VIEW, { 'code.siblingLens': false, 'featureFiles.siblingHovers': false }, [NODE], 'workspace', true);

  it('says which preset the values make, or none', () => {
    expect(state.preset).toBe('standard');
    expect(settingsState(VIEW, { 'featureFiles.caseBadge': false }, [], 'user', false).preset).toBeUndefined();
  });

  it('lists each setting the server describes in its section, on unless turned off', () => {
    expect(state.sections.map((section) => section.title)).toEqual(['In feature files', 'In step definitions and semantics']);
    expect(state.sections[0]!.settings).toEqual([
      { key: 'featureFiles.caseBadge', title: 'Case badge', description: 'The case it tests.', example: '✓ nominal', shown: true },
      { key: 'featureFiles.siblingHovers', title: 'Sibling steps in hovers', description: 'The other steps.', example: 'Sibling steps', shown: false },
    ]);
  });

  it("keeps the client's own settings as they come, with where they are saved", () => {
    expect(state).toMatchObject({ target: 'workspace', hasWorkspace: true, project: [NODE] });
    expect(state.presets).toEqual(VIEW.presets.map(({ id, title, description }) => ({ id, title, description })));
  });
});

describe('a preset applied', () => {
  it('turns off what it hides and leaves the rest to its default, on', () => {
    expect(presetValues(VIEW, 'standard')).toEqual({ 'featureFiles.caseBadge': undefined, 'featureFiles.siblingHovers': false, 'code.siblingLens': false });
    expect(presetValues(VIEW, 'unknown')).toEqual({});
  });
});
