import { optionAsked } from '../../../../vocabulary/option-asked';

/** One option of a choice, a radio of a group or an option of a select: its value, and the label the user reads. */
export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

export function choiceAmong<Option extends ChoiceOption>(options: readonly Option[], asked: string): Option | undefined {
  return optionAsked(options, asked, (option) => option);
}

/** How a failure shows an option: its value, and its label beside it when the two differ. */
export function choiceShown(option: ChoiceOption): string {
  return option.label === '' || option.label === option.value ? `"${option.value}"` : `"${option.value}" (${option.label})`;
}

/** Why a dropdown read no choice, when it did not. */
export function unreadableChoices(element: object): string | undefined {
  const why: unknown = (element as { unreadableChoices?: unknown }).unreadableChoices;
  return typeof why === 'string' ? why : undefined;
}
