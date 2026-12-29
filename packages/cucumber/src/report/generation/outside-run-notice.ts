import type { MessageKey } from '../../i18n/catalogs';
import type { Translate } from '../../i18n/translate';
import type { OutsideRunGap } from '../../model/judgements/project/run/gaps/outside-run-gaps';

const GAP_KEYS: Readonly<Record<OutsideRunGap, MessageKey>> = {
  report: 'run.outsideRun.report',
  ways: 'run.outsideRun.ways',
  environment: 'run.outsideRun.environment',
  variables: 'run.outsideRun.variables',
  stack: 'run.outsideRun.stack',
};

export function outsideRunNotice(gaps: readonly OutsideRunGap[], translate: Translate<MessageKey>): string {
  if (gaps.length === 0) return '';
  return [translate('run.outsideRun.heading'), ...gaps.map((gap) => `  · ${translate(GAP_KEYS[gap])}`)].join('\n');
}
