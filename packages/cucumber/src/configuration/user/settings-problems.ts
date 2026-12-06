import { SUPPORTED_LOCALES, type MessageKey, type Translate } from '../../i18n';
import { SETTING_KEYS, type SettingsProblem } from './user-settings';

/** What a refused setting means, naming what is accepted. */
export function describeProblem(problem: SettingsProblem, translate: Translate<MessageKey>): string {
  switch (problem.kind) {
    case 'unreadable':
      return translate('config.unreadable', { reason: problem.reason });
    case 'unknownKey':
      return translate('config.unknownKey', { key: problem.key, keys: SETTING_KEYS.join(', ') });
    case 'invalidLocale':
      return translate('config.invalidLocale', { value: problem.value, locales: SUPPORTED_LOCALES.join(', ') });
    case 'invalidPort':
      return translate('config.invalidPort', { value: problem.value });
  }
}
