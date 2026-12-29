import { CATALOGS, type MessageKey } from '../../../i18n';
import type { GuideStepId } from './ci-guide';
import { escapeRegExp } from '../../../support/escape-regexp';
import { PROTECTED_BRANCH } from '../hub-refused';

/** What a failed job's log shows went wrong, by the step of the guide that sets it right. */
export type CiFailure = 'nothingCollected' | 'triggerProjectMissing' | 'notAHub' | 'pushRefused' | 'triggerRefused';

/**
 * How the fix reaches GitLab: a setting is read again by the failed job retried; a file, only by a new pipeline —
 * retried, the job would run the old commit again.
 */
export type CiFollowUp = 'retry' | 'push';

export interface CiDiagnosis {
  readonly failure: CiFailure;
  /** The step to do again; none when the fix is outside the guide. */
  readonly step?: GuideStepId;
  readonly then: CiFollowUp;
}

interface Rule {
  readonly failure: CiFailure;
  readonly step?: GuideStepId;
  readonly then: CiFollowUp;
  readonly matches: (log: string) => boolean;
}

const any = (...patterns: RegExp[]) => (log: string): boolean => patterns.some((pattern) => pattern.test(log));

/**
 * The library's own lines in every language a job may speak: its locale is the machine's that wrote the pipeline, not
 * this one's. Matched on their fixed words, the values left free.
 */
function ownMessage(key: MessageKey): (log: string) => boolean {
  const patterns = Object.values(CATALOGS).flatMap((catalog) => {
    const message = catalog[key];
    const texts = typeof message === 'string' ? [message] : Object.values(message);
    return texts.map((text) => new RegExp(text.split(/\{\w+\}/).map(escapeRegExp).join('.*?')));
  });
  return (log) => patterns.some((pattern) => pattern.test(log));
}

const PROJECT_MISSING = /downstream project could not be found/i;

/**
 * What GitLab shows of a failed trigger job, which has no log: only in the tooltip of its red badge, which cannot be
 * selected. The page offers them to click, worded as GitLab words them.
 */
export const TRIGGER_FAILURES: readonly string[] = [
  'downstream pipeline can not be created, Insufficient permissions to create a downstream pipeline',
  'downstream project could not be found',
];

// In the order of the guide's steps. Learnt from real logs, one rule at a time: a log no rule knows is the next rule to write.
const RULES: readonly Rule[] = [
  { failure: 'nothingCollected', step: 'pipeline', then: 'push', matches: ownMessage('history.collect.nothing') },
  { failure: 'triggerProjectMissing', step: 'pipeline', then: 'push', matches: (log) => PROJECT_MISSING.test(log) },
  { failure: 'notAHub', then: 'retry', matches: ownMessage('history.collect.notAHub') },
  {
    failure: 'pushRefused',
    step: 'allowlist',
    then: 'retry',
    matches: (log) =>
      ownMessage('history.collect.cloneRefused')(log)
      || ownMessage('hub.refusal.protectedBranch')(log)
      || any(...PROTECTED_BRANCH, /pre-receive hook declined/i, /HTTP Basic: Access denied/i, /The requested URL returned error: 403/i)(log),
  },
  { failure: 'triggerRefused', step: 'push', then: 'retry', matches: (log) => !PROJECT_MISSING.test(log) && any(/insufficient permissions to (create a downstream pipeline|trigger)/i, /downstream pipeline can ?not be created/i)(log) },
];

/** Every known failure the log shows, the first step to do again first. */
export function diagnoseCiLog(log: string): CiDiagnosis[] {
  return RULES.filter((rule) => rule.matches(log)).map(({ failure, step, then }) => ({ failure, ...(step !== undefined ? { step } : {}), then }));
}
