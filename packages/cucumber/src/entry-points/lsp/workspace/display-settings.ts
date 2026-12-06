/** Everything the server shows that one may not want to see, each switched by its own setting, on by default. */
export const DISPLAY_SETTINGS = [
  'featureFiles.useCaseLens',
  'featureFiles.boxLens',
  'featureFiles.caseBadge',
  'featureFiles.actorColors',
  'dimPlainSteps',
  'featureFiles.migrationStatusBar',
  'featureFiles.undefinedSteps',
  'featureFiles.runFindings',
  'featureFiles.severalActs',
  'featureFiles.scopeHovers',
  'featureFiles.siblingHovers',
  'code.usageLenses',
  'code.siblingLens',
  'code.caseChecklist',
  'code.actorViewLens',
] as const;

export type DisplaySetting = (typeof DISPLAY_SETTINGS)[number];

/** Whether a feature of the display is on: what is off, the server does not send. */
export type Shows = (setting: DisplaySetting) => boolean;

export const SHOWS_EVERYTHING: Shows = () => true;

/** The settings under `semanticCucumber`, nested as a client gives a section, or flat as a settings file writes them. */
export function readDisplaySettings(section: unknown): Shows {
  return (setting) => valueAt(section, setting) !== false;
}

function valueAt(section: unknown, setting: string): unknown {
  if (typeof section !== 'object' || section === null) return undefined;
  const flat = (section as Record<string, unknown>)[setting];
  if (flat !== undefined) return flat;
  return setting.split('.').reduce<unknown>((value, key) => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined), section);
}
