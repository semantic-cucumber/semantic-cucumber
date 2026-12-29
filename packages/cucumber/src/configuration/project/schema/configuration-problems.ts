import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../../i18n';
import { RefusedInput } from '../../../support/failures/refused-input';
import { mistypedIn, unknownIn, type MistypedValue, type UnknownKey } from '../../../support/json-schema/schema-violations';
import { RUN_CONFIG_SCHEMA } from './run-config-schema';

export type ConfigurationSource = 'semantic-cucumber.json' | '--format-options';

/** A configuration holds values of another type than the library reads. */
export class MistypedConfiguration extends RefusedInput {
  constructor(
    readonly mistyped: readonly MistypedValue[],
    readonly source: ConfigurationSource = 'semantic-cucumber.json',
  ) {
    super(describeMistypedValues(mistyped, createTranslator(CATALOGS.en, 'en'), source));
  }
}

export function mistypedValues(configuration: unknown): MistypedValue[] {
  return mistypedIn(configuration, RUN_CONFIG_SCHEMA).filter(outsideSecrets);
}

/** Never refused: a project may be read by an older version than the one its configuration was written for. */
export function unknownKeys(configuration: unknown): UnknownKey[] {
  return unknownIn(configuration, RUN_CONFIG_SCHEMA).filter(outsideSecrets);
}

// `secrets` has a refusal of its own, stricter: a key that is not read there would leave a value readable in the results.
function outsideSecrets({ path }: MistypedValue | UnknownKey): boolean {
  return path[0] !== 'secrets';
}

export function describeMistypedValues(mistyped: readonly MistypedValue[], translate: Translate<MessageKey>, source: ConfigurationSource): string {
  return [translate('configuration.mistyped', { count: mistyped.length, source }), ...mistyped.map((value) => `  ${mistypedLine(value, translate)}`)].join('\n');
}

function mistypedLine(value: MistypedValue, translate: Translate<MessageKey>): string {
  if (value.kind === 'unlistedValue') return translate('configuration.unlistedValue', { key: shown(value.path), found: value.found, listed: enumerated(value.listed, 'configuration.and', translate) });
  const expected = enumerated(value.expected.map((type) => translate(`configuration.type.${type}`)), 'configuration.or', translate);
  if (value.path.length === 0) return translate('configuration.notAnObject');
  const line = translate('configuration.wrongType', { key: shown(value.path), expected, found: translate(`configuration.type.${value.found}`) });
  return lacksItsQuotes(value) ? `${line} ${translate('configuration.writeBetweenQuotes')}` : line;
}

function lacksItsQuotes({ expected, found }: Extract<MistypedValue, { kind: 'wrongType' }>): boolean {
  return expected.includes('string') && (found === 'number' || found === 'boolean');
}

export function describeUnknownKeys(keys: readonly UnknownKey[], translate: Translate<MessageKey>, source: ConfigurationSource = 'semantic-cucumber.json'): string {
  return [translate('configuration.unknownKeys', { count: keys.length, source }), ...keys.map((key) => `  ${unknownKeyLine(key, translate)}`)].join('\n');
}

function unknownKeyLine({ path, closest, accepted }: UnknownKey, translate: Translate<MessageKey>): string {
  const key = shown(path);
  if (closest !== undefined) return translate('configuration.closestKey', { key, closest: shown([...path.slice(0, -1), closest]) });
  return translate('configuration.unreadKey', { key, accepted: enumerated(accepted, 'configuration.and', translate) });
}

function shown(path: readonly string[]): string {
  return path.join('.');
}

function enumerated(items: readonly string[], conjunction: 'configuration.and' | 'configuration.or', translate: Translate<MessageKey>): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${translate(conjunction)} ${items[items.length - 1]}`;
}
