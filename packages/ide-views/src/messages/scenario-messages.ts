import type { LinkMessage } from './link-messages';

export type ScenarioView = 'box' | 'sequence';

export type ScenarioPageMessage = LinkMessage | { readonly type: 'openFullReport' } | { readonly type: 'close' };

export interface MessageToScenarioPage {
  readonly type: 'show';
  readonly view: ScenarioView;
}
