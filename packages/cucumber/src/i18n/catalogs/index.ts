import type { Locale } from '../locale';
import type { Catalog } from '../message';
import type { Translate } from '../translate';
import { en, type MessageKey } from './en';
import { fr } from './fr';

export type { MessageKey };

export type Translator = Translate<MessageKey>;

export const CATALOGS: Readonly<Record<Locale, Catalog<MessageKey>>> = { en, fr };
