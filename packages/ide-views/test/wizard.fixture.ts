import type { ChoiceStep, TextStep, WizardFile, WizardLabels, WizardOption, WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

export const LABELS: WizardLabels = {
  back: 'Back',
  cancel: 'Cancel',
  next: 'Continue',
  finish: 'Write',
  filter: 'Type to filter',
  nothingMatches: 'Nothing matches',
  nothingDeclared: 'Nothing declared yet',
  suggested: 'suggested by the step',
  changeAnswer: 'Change this answer',
  files: 'Files',
  showFile: 'Show the code',
  created: 'created',
  modified: 'modified',
  ready: 'Ready to write',
  discardAnswers: 'Discard the answers given?',
  discard: 'Discard',
  keepGoing: 'Keep going',
  writeLater: 'Write it later',
};

export const option = (id: string, label: string, more: Partial<WizardOption> = {}): WizardOption => ({ id, label, tags: [], ...more });

export const choice = (options: readonly WizardOption[], more: Partial<ChoiceStep> = {}): ChoiceStep => ({ kind: 'choice', id: 'what', label: 'What', question: 'What do you check?', sections: [{ options }], pinned: [], filters: [], ...more });

export const textStep = (more: Partial<TextStep> = {}): TextStep => ({ kind: 'text', id: 'name', label: 'Name', question: 'Its name?', value: '', chips: [], multiline: false, ...more });

export const stateOf = (more: Partial<WizardState> = {}): WizardState => ({ session: 'walk', title: 'New check', subject: 'Then the order is placed', recap: { lines: [] }, answered: 0, labels: LABELS, finished: false, ...more });

export const fileOf = (path: string, created: boolean, why: string): WizardFile => ({ path, uri: `file:///p/${path}`, created, why, after: '' });
