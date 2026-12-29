import type { ChosenUseCase, ComposedStep, ComposedTask, WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { LinkMessage } from './link-messages';
import type { CheckOutcome, WalkMessage } from './wizard-messages';

export type ComposerPageMessage =
  | WalkMessage
  | LinkMessage
  | { readonly type: 'ready'; readonly screenWidth: number }
  | { readonly type: 'write' }
  | { readonly type: 'observe'; readonly useCase?: ChosenUseCase }
  | { readonly type: 'assign'; readonly item: string; readonly line: number }
  | { readonly type: 'unassign'; readonly item: string }
  | { readonly type: 'newStep'; readonly item: string; readonly keyword: 'Given' | 'Then'; readonly phrase: string }
  | { readonly type: 'edit'; readonly text: string }
  | { readonly type: 'fill' | 'present'; readonly step: number }
  | { readonly type: 'task'; readonly index: number };

export interface Composed {
  readonly title: string;
  readonly html: string;
  readonly observed: string;
  readonly useCaseModal: string;
  readonly steps: readonly ComposedStep[];
  readonly tasks: readonly ComposedTask[];
  readonly write: string;
}

export interface RunStep {
  readonly index: number;
  readonly status: string;
  readonly text: string;
  readonly message?: string;
  readonly durationMs?: number;
}

export type RunEvent = { readonly kind: 'environment'; readonly message: string } | ({ readonly kind: 'step' } & RunStep);

export interface RunEnd {
  readonly ok: boolean;
  readonly cause?: string;
  readonly action?: string;
  readonly details?: readonly string[];
}

export type MessageToComposerPage =
  | ({ readonly type: 'composed' } & Composed)
  | { readonly type: 'scenario'; readonly text: string }
  | { readonly type: 'select'; readonly start: number; readonly end: number }
  | { readonly type: 'observed'; readonly html: string }
  | { readonly type: 'runStarted' }
  | { readonly type: 'runEvent'; readonly event: RunEvent }
  | ({ readonly type: 'runEnded' } & RunEnd)
  | { readonly type: 'state'; readonly state: WizardState; readonly line?: number }
  | ({ readonly type: 'check' } & CheckOutcome)
  | { readonly type: 'closeBand' };

export interface ComposerTexts {
  readonly lead: string;
  readonly scenario: string;
  readonly leftToWrite: string;
  readonly newScenario: string;
  readonly writeNow: string;
  readonly loading: string;
  readonly marks: { readonly done: string; readonly partial: string; readonly fill: string; readonly migrate: string };
}
