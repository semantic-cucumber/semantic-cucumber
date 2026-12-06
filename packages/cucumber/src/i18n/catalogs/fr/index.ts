import type { Catalog } from '../../message';
import type { MessageKey } from '../en';
import { reportShell } from './report-shell';
import { console } from './console';
import { reportPages } from './report-pages';
import { reportBack } from './report-back';
import { reportCommon } from './report-common';
import { reportFront } from './report-front';
import { reportGuidance } from './report-guidance';
import { editor } from './editor';

export const fr: Catalog<MessageKey> = { ...reportShell, ...console, ...reportPages, ...reportBack, ...reportCommon, ...reportFront, ...reportGuidance, ...editor };
