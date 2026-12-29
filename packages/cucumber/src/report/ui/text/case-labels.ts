import type { MessageKey } from '../../../i18n/catalogs';
import type { ViewText } from '../../../support/view-text';

const CASE_KEYS: Readonly<Record<string, MessageKey>> = {
  nominal: 'case.nominal',
  unauthenticated: 'case.unauthenticated',
  forbidden: 'case.forbidden',
  credentialsRefused: 'case.credentialsRefused',
  notFound: 'case.notFound',
  badRequest: 'case.badRequest',
  conflict: 'case.conflict',
  businessRefusal: 'case.businessRefusal',
  tooManyRequests: 'case.tooManyRequests',
  serverError: 'case.serverError',
  undetermined: 'case.undetermined',
  inputDown: 'case.inputDown',
  outage: 'case.outage',
  eventRejected: 'case.ignored',
  ignored: 'case.ignored',
};

/** A case as the report names it: its text of the catalog, the event that brought it after it, else as written. */
export function caseSaidOf(kind: string): ViewText {
  if (kind.startsWith('event:')) return { key: 'action.case.withEvent', params: { case: caseSaidOf(kind.slice('event:'.length)) } };
  const key = CASE_KEYS[kind];
  return key ? { key } : kind;
}

// The model names families in French (its identifiers): the label is the reader's language.
const FAMILY_KEYS: Readonly<Record<string, MessageKey>> = {
  mail: 'family.mail',
  event: 'family.event',
  partner: 'family.partner',
  ui: 'family.ui',
  push: 'family.push',
  database: 'family.database',
  cache: 'family.cache',
  storage: 'family.storage',
};

/** A nature of system as the report names it: its text of the catalog, else as written. */
export function familySaidOf(family: string): ViewText {
  const key = FAMILY_KEYS[family];
  return key ? { key } : family;
}

// The analysis writes an effect's default label in English: the reader sees it in their language.
const DEFAULT_EFFECT_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  Mail: 'family.mail',
  'Message bus': 'family.event',
  Event: 'family.event',
  'Real-time push': 'family.push',
  Interface: 'family.ui',
  Database: 'family.database',
  Cache: 'family.cache',
  'Browser storage': 'family.storage',
};

/** An effect's label as the report says it: a default label from the catalog, another as written. */
export function effectLabelSaidOf(label: string): ViewText {
  const key = DEFAULT_EFFECT_LABEL_KEYS[label];
  return key ? { key } : label;
}

const SYSTEM_TYPE_KEYS: Readonly<Record<string, MessageKey>> = {
  mail: 'systemType.mail',
  event: 'systemType.event',
  partner: 'systemType.partner',
  database: 'systemType.base',
  cache: 'systemType.cache',
  storage: 'systemType.storage',
  ui: 'systemType.ui',
};

/** The type of a nature, as a tooltip names it: its text of the catalog, another as written, none as a system. */
export function systemTypeSaidOf(family: string): ViewText {
  const key = SYSTEM_TYPE_KEYS[family];
  return key ? { key } : family || { key: 'systemType.system' };
}

const STATUS_KEYS: Readonly<Record<string, MessageKey>> = {
  passed: 'status.passed',
  failed: 'status.failed',
  pending: 'status.pending',
  skipped: 'status.skipped',
  undefined: 'status.undefined',
  ambiguous: 'status.ambiguous',
  unknown: 'status.unknown',
};

/** A status as the report names it: its text of the catalog, another as written. */
export function statusSaidOf(status: string): ViewText {
  const key = STATUS_KEYS[status];
  return key ? { key } : status;
}
