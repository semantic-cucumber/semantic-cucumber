import type { MessageKey, Translate } from '../../../i18n';
import { closestAmong } from '../../../support/closest-word';
import type { OptionRefusal } from './command-options';

// Three lines at most, never the whole help under one line of error.
export function optionRefusalLines(refusal: OptionRefusal, shownCommand: string | undefined, translate: Translate<MessageKey>): string[] {
  return [...optionLines(refusal, translate), shownCommand === undefined ? translate('cli.seeHelp') : translate('cli.seeCommandHelp', { command: shownCommand })];
}

export function unknownCommandLines(command: string, shownCommands: readonly string[], translate: Translate<MessageKey>): string[] {
  const suggestion = closestAmong(command, [...shownCommands]);
  return [translate('cli.unknownCommand', { command }), ...(suggestion !== undefined ? [translate('cli.didYouMean', { option: suggestion })] : []), translate('cli.seeHelp')];
}

function optionLines(refusal: OptionRefusal, translate: Translate<MessageKey>): string[] {
  if (refusal.kind === 'needs') return [translate('cli.optionNeeds', { option: refusal.option, needed: refusal.needed })];
  if (refusal.kind === 'missingValue') return [translate('cli.optionNeedsValue', { option: refusal.option })];
  if (refusal.kind === 'elsewhere') {
    return [translate('cli.optionElsewhere', { option: refusal.option, command: refusal.command }), `  ${translate('cli.optionReadBy', { commands: refusal.readBy.join(', ') })}`];
  }
  return [translate('cli.unknownOption', { option: refusal.option }), ...(refusal.suggestion !== undefined ? [translate('cli.didYouMean', { option: refusal.suggestion })] : [])];
}

