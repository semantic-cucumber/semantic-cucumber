import type { MessageKey, Translate } from '../../../../i18n';
import type { Choice, Prompter } from '../questions';
import { templateVariables, type ConnectionKind, type SuiteVariable, type UrlTemplate } from './connections';

export interface SettledConnection {
  readonly template?: UrlTemplate;
  /** An address typed in place of the proposal: the default of the variable `init.ts` reads it from. */
  readonly defaultOf?: SuiteVariable;
}

type ConnectionChoice = 'keep' | 'other' | 'none';

/** The variable another address is read from, when the proposal reads none or several. */
const OWN_VARIABLE: Readonly<Record<ConnectionKind, string>> = {
  baseUrl: 'APP_BASE_URL',
  database: 'DATABASE_URL',
  broker: 'BROKER_URL',
  mock: 'MOCK_BASE_URL',
  cache: 'REDIS_URL',
};

export function connectionDefault(template: UrlTemplate, variables: readonly SuiteVariable[]): string | undefined {
  let unknown = false;
  const resolved = template.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => {
    const fallback = variables.find((variable) => variable.name === name)?.fallback;
    if (fallback === undefined) unknown = true;
    return fallback ?? '';
  });
  return unknown ? undefined : resolved;
}

export async function askConnection(
  kind: ConnectionKind,
  proposed: UrlTemplate | undefined,
  variables: readonly SuiteVariable[],
  readBySuite: (name: string) => boolean,
  prompter: Prompter,
  translate: Translate<MessageKey>,
): Promise<SettledConnection> {
  const optional = kind !== 'baseUrl';
  const variable = variableOfAddress(kind, proposed);
  if (proposed === undefined && !optional) return askAddressUntilGiven(variable, prompter);

  const none: Choice<ConnectionChoice> = { value: 'none', name: translate('existing.choice.none') };
  const choices: Choice<ConnectionChoice>[] = [
    ...(proposed === undefined ? [] : [{ value: 'keep' as const, name: proposalLabel(proposed, variables, readBySuite, translate) }]),
    ...(proposed === undefined && optional ? [none] : []),
    { value: 'other', name: translate('existing.choice.other'), description: translate('existing.choice.otherBack') },
    ...(proposed !== undefined && optional ? [none] : []),
  ];
  for (;;) {
    const chosen = await prompter.select(translate(`existing.ask.${kind}` as MessageKey), choices);
    if (chosen === 'keep' && proposed !== undefined) return { template: proposed };
    if (chosen === 'none') return {};
    const typed = await askAddress(variable, prompter);
    if (typed !== undefined) return typed;
  }
}

function variableOfAddress(kind: ConnectionKind, proposed: UrlTemplate | undefined): string {
  const read = proposed === undefined ? [] : templateVariables(proposed);
  return read.length === 1 && read[0] !== undefined ? read[0] : OWN_VARIABLE[kind];
}

async function askAddressUntilGiven(variable: string, prompter: Prompter): Promise<SettledConnection> {
  for (;;) {
    const typed = await askAddress(variable, prompter);
    if (typed !== undefined) return typed;
  }
}

/** None when left empty: an address asked from a menu goes back to it. */
async function askAddress(variable: string, prompter: Prompter): Promise<SettledConnection | undefined> {
  const address = (await prompter.input(`${variable} =`)).trim();
  return address === '' ? undefined : { template: `\${${variable}}`, defaultOf: { name: variable, fallback: address } };
}

function proposalLabel(
  proposed: UrlTemplate,
  variables: readonly SuiteVariable[],
  readBySuite: (name: string) => boolean,
  translate: Translate<MessageKey>,
): string {
  const read = templateVariables(proposed);
  if (read.length === 0) return translate('existing.choice.use', { address: proposed });
  const fallback = connectionDefault(proposed, variables);
  const shownDefault = fallback === undefined ? translate('existing.choice.noDefault') : translate('existing.choice.default', { address: fallback });
  const key: MessageKey = read.every(readBySuite) ? 'existing.choice.read' : 'existing.choice.readNew';
  return translate(key, { variables: read.join(', '), default: shownDefault });
}
