import type { Catalog } from '../../message';
import { reportShell } from './report-shell';
import { console } from './console';
import { reportPages } from './report-pages';
import { reportBack } from './report-back';
import { reportCommon } from './report-common';
import { reportFront } from './report-front';
import { reportGuidance } from './report-guidance';
import { editor } from './editor';

/** The reference catalog: its keys are the only keys, every other language must provide them all. */
export const en = { ...reportShell, ...console, ...reportPages, ...reportBack, ...reportCommon, ...reportFront, ...reportGuidance, ...editor } satisfies Catalog;

export type MessageKey = keyof typeof en;
