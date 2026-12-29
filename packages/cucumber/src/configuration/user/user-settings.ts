import { jsonIn } from '../../support/files/kept-json';
import { replaceFile } from '../../support/files/replaced-file';
import fs from 'node:fs';
import { SUPPORTED_LOCALES } from '../../i18n';

/** The port of the served report when nothing says otherwise: a fixed one keeps its addresses across launches. */
export const DEFAULT_PORT = 4242;

export const SETTING_KEYS = ['locale', 'port'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export interface UserSettings {
  readonly locale?: string;
  readonly port?: number;
}

/** Why a file or a value was not taken: said to the user, never thrown at a command. */
export type SettingsProblem =
  | { readonly kind: 'unreadable'; readonly reason: string }
  | { readonly kind: 'unknownKey'; readonly key: string }
  | { readonly kind: 'invalidLocale'; readonly value: string }
  | { readonly kind: 'invalidPort'; readonly value: string };

export interface SettingsReading {
  readonly settings: UserSettings;
  /** What was left out of the file, the rest being taken. */
  readonly problems: readonly SettingsProblem[];
}

/** The user's settings file: read leniently, written one validated value at a time. */
export class UserSettingsFile {
  constructor(readonly file: string) {}

  read(): SettingsReading {
    let stored: unknown;
    try {
      if (!fs.existsSync(this.file)) return { settings: {}, problems: [] };
      stored = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (error) {
      return { settings: {}, problems: [{ kind: 'unreadable', reason: error instanceof Error ? error.message : String(error) }] };
    }
    if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) {
      return { settings: {}, problems: [{ kind: 'unreadable', reason: 'not a JSON object' }] };
    }
    const settings: Record<string, unknown> = {};
    const problems: SettingsProblem[] = [];
    for (const [key, value] of Object.entries(stored)) {
      if (!isSettingKey(key)) {
        problems.push({ kind: 'unknownKey', key });
        continue;
      }
      const checked = checkSetting(key, String(value));
      if ('problem' in checked) problems.push(checked.problem);
      else settings[key] = checked.value;
    }
    return { settings: settings as UserSettings, problems };
  }

  /** Writes one setting, `undefined` removing it. A refused value leaves the file untouched and says why. */
  write(key: string, raw: string | undefined): SettingsProblem | undefined {
    if (!isSettingKey(key)) return { kind: 'unknownKey', key };
    const checked = raw === undefined ? { value: undefined } : checkSetting(key, raw);
    if ('problem' in checked) return checked.problem;
    const unreadable = this.read().problems.find((problem) => problem.kind === 'unreadable');
    if (unreadable !== undefined) return unreadable;
    // What this version does not know, a setting or its value, was written by another one.
    const { [key]: _former, ...others } = (jsonIn(this.file) ?? {}) as Record<string, unknown>;
    const settings = checked.value === undefined ? others : { ...others, [key]: checked.value };
    replaceFile(this.file, `${JSON.stringify(settings, null, 2)}\n`);
    return undefined;
  }
}

function isSettingKey(key: string): key is SettingKey {
  return (SETTING_KEYS as readonly string[]).includes(key);
}

function checkSetting(key: SettingKey, raw: string): { readonly value: string | number } | { readonly problem: SettingsProblem } {
  const value = raw.trim();
  if (key === 'locale') {
    const language = value.split(/[-_]/)[0]?.toLowerCase();
    return SUPPORTED_LOCALES.some((locale) => locale === language) ? { value } : { problem: { kind: 'invalidLocale', value: raw } };
  }
  const port = Number(value);
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? { value: port } : { problem: { kind: 'invalidPort', value: raw } };
}

/** The port the report is served on: `--port`, else the user's setting, else 4242. An invalid `--port` is refused. */
export function servedPort(given: string | undefined, settings: UserSettings): number | SettingsProblem {
  if (given === undefined) return settings.port ?? DEFAULT_PORT;
  const checked = checkSetting('port', given);
  return 'problem' in checked ? checked.problem : Number(checked.value);
}
