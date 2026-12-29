export type SettingsTarget = 'workspace' | 'user';

export interface ClientSetting {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly value: string;
  readonly defaultValue: string;
  readonly detected?: string;
}

export interface SettingsPreset {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface DisplaySetting {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly example: string;
  readonly shown: boolean;
}

export interface SettingsState {
  readonly target: SettingsTarget;
  readonly hasWorkspace: boolean;
  readonly preset?: string;
  readonly presets: readonly SettingsPreset[];
  readonly sections: readonly { readonly title: string; readonly settings: readonly DisplaySetting[] }[];
  readonly project: readonly ClientSetting[];
}

export type SettingsPageMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'target'; readonly target: SettingsTarget }
  | { readonly type: 'toggle'; readonly key: string; readonly shown: boolean }
  | { readonly type: 'preset'; readonly preset: string }
  | { readonly type: 'project'; readonly key: string; readonly value?: string };

export type MessageToSettingsPage = { readonly type: 'state'; readonly state: SettingsState };

export interface SettingsTexts {
  readonly title: string;
  readonly lead: string;
  readonly saveFor: string;
  readonly workspace: string;
  readonly workspaceTitle: string;
  readonly noWorkspace: string;
  readonly user: string;
  readonly userTitle: string;
  readonly density: string;
  readonly custom: string;
  readonly project: string;
  readonly reset: string;
  readonly backTo: string;
}
