import { SUPPORTED_LOCALES, type Locale } from '../../../../../i18n/locale';
import { catalogText, type CatalogText } from "../../../../../support/view-text";
import { languageName } from "../../../../ui/text/locale-flags";

/** Where a served page reads the user's settings: the server's own, not a project's. */
export const SETTINGS_ADDRESS = "/__semantic-cucumber/settings";

export interface SettingsLanguage {
  readonly code: string;
  readonly name: string;
  readonly on: boolean;
}

/** The wordings the panel fills, said. */
export interface SettingsWords {
  readonly portSaved: string;
  readonly file: string;
}

/** What the server draws of the settings panel, and what it fills: keys of the catalog. */
export interface SettingsView {
  readonly open: CatalogText;
  readonly language: CatalogText;
  readonly languagesLabel: CatalogText;
  readonly languages: readonly SettingsLanguage[];
  readonly port: CatalogText;
  readonly save: CatalogText;
  readonly words: { readonly [Word in keyof SettingsWords]: CatalogText };
}

export interface ServerSettings {
  readonly port: number;
  readonly file: string;
}

export interface SettingsShown {
  readonly port: string;
  readonly file: string;
}

export interface PortAnswerShown {
  readonly text: string;
  readonly bad: boolean;
}

export function settingsViewOf(locale: Locale): SettingsView {
  return {
    open: catalogText("settings.open"),
    language: catalogText("settings.language"),
    languagesLabel: catalogText("splash.language"),
    languages: SUPPORTED_LOCALES.map((code) => ({
      code,
      name: languageName(code),
      on: code === locale,
    })),
    port: catalogText("settings.port"),
    save: catalogText("settings.save"),
    words: {
      portSaved: catalogText("settings.portSaved"),
      file: catalogText("settings.file", { file: "{file}" }),
    },
  };
}

export function settingsShownOf(
  settings: ServerSettings,
  words: SettingsWords,
): SettingsShown {
  return {
    port: String(settings.port),
    file: words.file.replace("{file}", settings.file),
  };
}

export function portAnswerOf(
  refusal: string | undefined,
  words: SettingsWords,
): PortAnswerShown {
  return refusal === undefined
    ? { text: words.portSaved, bad: false }
    : { text: refusal, bad: true };
}
