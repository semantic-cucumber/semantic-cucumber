import { pointsBetween, shownPercent } from '../../../../model/judgements/project/coverage/percent';
import { signOf } from '../signed-change';

/** How a change reads, `{change}` in each form, already translated. */
export interface ChangeForms {
  readonly points: { readonly one: string; readonly other: string };
  readonly count: string;
  readonly seconds: string;
  /** The page's language: a decimal is written as it writes it, `59,1` in French. */
  readonly locale: string;
}

export interface MeasureChange {
  readonly text: string;
  readonly down: boolean;
}

export function isPercentMetric(metric: string): boolean {
  return ['cases', 'routes', 'semantic', 'quality', 'green'].includes(metric);
}

function numberIn(locale: string, value: number): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function shownMeasureOf(metric: string, value: number, locale: string): string {
  if (isPercentMetric(metric)) return `${numberIn(locale, shownPercent(value))}%`;
  return metric === 'duration' ? `${numberIn(locale, value)} s` : numberIn(locale, Math.round(value));
}

// A run is measured to the tenth: 0 is a run too short to show, never one that took no time. The axis keeps its 0.
export function saidMeasureOf(metric: string, value: number, locale: string): string {
  return metric === 'duration' && value === 0 ? `< ${numberIn(locale, 0.1)} s` : shownMeasureOf(metric, value, locale);
}

export function measureChangeOf(metric: string, values: readonly number[], forms: ChangeForms): MeasureChange {
  if (values.length < 2) return { text: '', down: false };
  const moved = pointsBetween(values[0]!, values[values.length - 1]!);
  const signed = signOf(moved) + numberIn(forms.locale, Math.abs(moved));
  const singular = new Intl.PluralRules(forms.locale).select(Math.abs(moved)) === 'one';
  const form = isPercentMetric(metric) ? (singular ? forms.points.one : forms.points.other) : metric === 'duration' ? forms.seconds : forms.count;
  return { text: form.replace('{change}', signed), down: metric === 'duration' ? moved > 0 : moved < 0 };
}
