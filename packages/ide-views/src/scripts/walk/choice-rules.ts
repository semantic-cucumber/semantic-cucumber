import type { ChoiceStep, WizardOption } from '@semantic-cucumber/cucumber/lsp-protocol';

import { INTENTION_CODICONS } from '../../icons';

// Below this, typing to filter saves nothing over a glance at the list.
const SEARCHABLE_FROM = 6;

export function pinnedOf(step: ChoiceStep): readonly WizardOption[] {
  return step.pinned ?? [];
}

export function filtersOf(step: ChoiceStep): readonly string[] {
  return step.filters ?? [];
}

function optionsOf(step: ChoiceStep): WizardOption[] {
  return [...step.sections.flatMap((section) => section.options), ...pinnedOf(step)];
}

export function isSearchable(step: ChoiceStep): boolean {
  return filtersOf(step).length > 0 || optionsOf(step).length >= SEARCHABLE_FROM;
}

export function isMarked(step: ChoiceStep): boolean {
  return optionsOf(step).some((option) => option.suggested || (option.intention !== undefined && INTENTION_CODICONS[option.intention] !== undefined));
}

export function matches(option: WizardOption, filter: string, chip: string | undefined): boolean {
  if (chip !== undefined && !(option.tags ?? []).includes(chip)) return false;
  const haystack = [option.label, option.description, option.detail].filter(Boolean).join(' ').toLowerCase();
  return filter.toLowerCase().split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
}

export function optionCodicon(option: WizardOption): string {
  if (option.suggested) return 'lightbulb';
  return (option.intention === undefined ? undefined : INTENTION_CODICONS[option.intention]) ?? 'circle-small';
}
