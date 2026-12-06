import type { MessageKey, Translate } from '../../../i18n';
import { DISPLAY_SETTINGS, type DisplaySetting } from '../workspace/display-settings';
import type { SettingsView } from '../protocol';

const PRESETS: readonly { readonly id: string; readonly shown: readonly DisplaySetting[] }[] = [
  { id: 'minimal', shown: ['featureFiles.undefinedSteps', 'featureFiles.runFindings', 'featureFiles.severalActs'] },
  { id: 'standard', shown: DISPLAY_SETTINGS.filter((setting) => setting !== 'code.siblingLens' && setting !== 'featureFiles.siblingHovers') },
  { id: 'everything', shown: DISPLAY_SETTINGS },
];

/** The display settings, by where they show, each with what it shows; and the ready-made sets of them. */
export function settingsView(translate: Translate<MessageKey>): SettingsView {
  const sectionOf = (setting: DisplaySetting) => (setting.startsWith('code.') ? 'code' : 'featureFiles');
  return {
    sections: (['featureFiles', 'code'] as const).map((section) => ({
      title: translate(`editor.settings.section.${section}`),
      settings: DISPLAY_SETTINGS.filter((setting) => sectionOf(setting) === section).map((key) => ({
        key,
        title: translate(`editor.settings.${key}.title` as MessageKey),
        description: translate(`editor.settings.${key}.description` as MessageKey),
        example: translate(`editor.settings.${key}.example` as MessageKey),
      })),
    })),
    presets: PRESETS.map(({ id, shown }) => ({
      id,
      title: translate(`editor.settings.preset.${id}.title` as MessageKey),
      description: translate(`editor.settings.preset.${id}.description` as MessageKey),
      shown,
    })),
  };
}
