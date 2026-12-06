import path from 'node:path';
import { camelCase, kebabCase } from '../../../../../authoring/planning/naming';
import { carriedKey, messageBusSource, pushChannelSource } from '../../../../../authoring/templates/templates';
import type { Translator } from '../../../../../i18n';
import { uriOf } from '../../../workspace/locations';
import { sketching } from '../../wizard-walk';
import type { Declaring, SystemDeclared } from './system-declaration';

export const MESSAGE_CARRIER_KINDS = ['MessageBus', 'PushChannel'] as const;
export type MessageCarrierKind = (typeof MESSAGE_CARRIER_KINDS)[number];

export function isMessageCarrier(kind: string): kind is MessageCarrierKind {
  return (MESSAGE_CARRIER_KINDS as readonly string[]).includes(kind);
}

const CARRIED_BY: Readonly<Record<MessageCarrierKind, { readonly question: 'topic' | 'message'; readonly example: string; readonly parts: string; readonly source: typeof messageBusSource }>> = {
  MessageBus: { question: 'topic', example: 'orders.placed', parts: 'topics', source: messageBusSource },
  PushChannel: { question: 'message', example: 'order-shipped', parts: 'messages', source: pushChannelSource },
};

/** A bus or a push channel declared on the way, with the topic or the message the check reads: the only one asked. */
export function messageCarrierDeclared(kind: MessageCarrierKind, typedName: string, declaring: Declaring): SystemDeclared {
  const { translate } = declaring;
  const name = kebabCase(typedName);
  const variable = camelCase(name);
  const carried = CARRIED_BY[kind];
  const file = path.join(declaring.semanticsDir, 'systems', `${name}.ts`);
  const showing = sketching(declaring.ask, () => ({ preview: { title: translate('editor.wizard.preview.system'), file: declaring.display(file), code: carried.source(name, '…', '  ') } }));
  const asked = showing(declaring.text(2, carried.question, carried.example, { recall: (told) => translate(`editor.wizard.definition.newSystem.${carried.question}.recall`, { name: told.trim() }) })).trim();
  return {
    target: `${variable}.${carried.parts}.${carriedKey(asked)}`,
    variable,
    kind,
    file,
    files: [{ uri: uriOf(file), after: carried.source(name, asked, '  '), why: translate('editor.wizard.files.system', { noun: translate(`editor.wizard.definition.newSystem.kindNoun.${kind}`), variable }) }],
  };
}

/** A topic or a message is keyed in the code by a name drawn from it: one must come out. */
export function carriedNameCheck(step: string, typed: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  const question = /^(topic|message)\d+$/.exec(step)?.[1] as 'topic' | 'message' | undefined;
  if (question === undefined) return undefined;
  return /^[A-Za-z_$][\w$]*$/.test(camelCase(typed)) ? { ok: true } : { ok: false, message: translate(`editor.wizard.definition.newSystem.${question}.invalid`) };
}
