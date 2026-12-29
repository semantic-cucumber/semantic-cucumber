import type { WizardFile, WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

export type WalkMessage =
  | { readonly type: 'cancel' | 'finish' | 'back' }
  | { readonly type: 'answer'; readonly step: string; readonly value: string }
  | { readonly type: 'goto'; readonly index: number }
  | { readonly type: 'check'; readonly step: string; readonly value: string; readonly preview?: true }
  | { readonly type: 'showFile'; readonly file: WizardFile; readonly title: string };

export interface CheckOutcome {
  readonly step: string;
  readonly ok: boolean;
  readonly message?: string;
  readonly preview?: WizardState['preview'];
}

export type WizardPageMessage = WalkMessage | { readonly type: 'ready' };

export type MessageToWizardPage = { readonly type: 'state'; readonly state: WizardState } | ({ readonly type: 'check' } & CheckOutcome);
