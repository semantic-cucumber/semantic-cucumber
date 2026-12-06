/** What the gear of the report shows: the languages, each with its flag, and the user's settings when given. */
export interface SettingsView {
  readonly locales: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly settings: { readonly file: string; readonly port: number } | null;
}

export function settingsViewOf(
  locales: readonly string[],
  flags: Readonly<Record<string, string>>,
  settings: SettingsView['settings'] | undefined,
): SettingsView {
  return { locales, flags, settings: settings ?? null };
}
