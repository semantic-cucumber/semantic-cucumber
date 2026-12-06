import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';
import type { ChangeForms } from './history-measures';

/** The words of the History panel, said in the page's language, their parameters kept between braces. */
export interface HistoryPanelText {
  readonly metrics: Readonly<Record<string, string>>;
  /** How a change reads, `{change}` in it: `+2 pts`, `+3`, `+1.5 s`. */
  readonly changes: ChangeForms;
  /** `{count}` points on `{track}` since `{date}`. */
  readonly summary: { readonly one: string; readonly other: string };
  readonly domainsBy: string;
  readonly wholeProject: string;
  readonly previous: string;
  /** Between `{from}` and `{to}`, on `{track}`: the bounds of what changed over time. */
  readonly range: string;
  readonly dragHint: string;
  /** `{track}` on `{to}`, against `{other}` on `{from}`: one track's last point against another's. */
  readonly versusRange: string;
  /** Against `{track}`, the reading of a compared track. */
  readonly against: string;
  readonly unchanged: string;
}

/** The panel's words, the script filling `{change}`, `{count}`, `{track}`, `{date}`, `{metric}` in. */
export function historyPanelText(translate: Translate<MessageKey>, locale: string): HistoryPanelText {
  const summary = (count: number): string => translate('splash.history.summary', { count, shown: '{count}', track: '{track}', date: '{date}' });
  return {
    metrics: {
      scenarios: translate('splash.history.metric.scenarios'),
      cases: translate('home.stat.cases'),
      routes: translate('home.stat.routes'),
      semantic: translate('home.stat.complete'),
      quality: translate('home.stat.quality'),
      green: translate('splash.history.metric.green'),
      duration: translate('splash.history.metric.duration'),
    },
    changes: {
      points: {
        one: translate('splash.history.change.points', { count: 1, sign: '', points: '{change}' }),
        other: translate('splash.history.change.points', { count: 2, sign: '', points: '{change}' }),
      },
      count: '{change}',
      seconds: translate('splash.history.change.seconds', { sign: '', seconds: '{change}' }),
      locale,
    },
    summary: { one: summary(1), other: summary(2) },
    domainsBy: translate('splash.history.domainsBy', { metric: '{metric}' }),
    wholeProject: translate('splash.history.wholeProject'),
    previous: translate('splash.history.previous', { change: '{change}' }),
    range: translate('splash.changes.range', { from: '{from}', to: '{to}', track: '{track}' }),
    dragHint: translate('splash.changes.dragHint'),
    versusRange: translate('splash.changes.versusRange', { track: '{track}', to: '{to}', other: '{other}', from: '{from}' }),
    against: translate('splash.changes.against', { track: '{track}' }),
    unchanged: translate('splash.changes.none'),
  };
}
