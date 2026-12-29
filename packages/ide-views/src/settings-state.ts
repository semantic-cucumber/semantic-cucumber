import type { SettingsView } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { ClientSetting, SettingsState, SettingsTarget } from './messages/settings-messages';

export function settingsState(view: SettingsView, shown: Readonly<Record<string, boolean>>, project: readonly ClientSetting[], target: SettingsTarget, hasWorkspace: boolean): SettingsState {
  const keys = view.sections.flatMap((section) => section.settings.map((setting) => setting.key));
  const isShown = (key: string) => shown[key] ?? true;
  const preset = view.presets.find((candidate) => keys.every((key) => isShown(key) === candidate.shown.includes(key)));
  return {
    target,
    hasWorkspace,
    ...(preset === undefined ? {} : { preset: preset.id }),
    presets: view.presets.map(({ id, title, description }) => ({ id, title, description })),
    sections: view.sections.map((section) => ({ title: section.title, settings: section.settings.map((setting) => ({ ...setting, shown: isShown(setting.key) })) })),
    project,
  };
}

// A setting left on, its default, is written undefined: the settings of the IDE keep only what differs.
export function presetValues(view: SettingsView, presetId: string): Record<string, false | undefined> {
  const preset = view.presets.find((candidate) => candidate.id === presetId);
  if (preset === undefined) return {};
  return Object.fromEntries(view.sections.flatMap((section) => section.settings.map((setting) => [setting.key, preset.shown.includes(setting.key) ? undefined : false])));
}
