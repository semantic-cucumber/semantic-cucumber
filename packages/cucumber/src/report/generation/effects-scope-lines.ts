import type { MessageKey } from '../../i18n/catalogs';
import type { Translate } from '../../i18n/translate';
import type { EffectsScope, UnjudgedReason } from '../../model/judgements/project/run/effects-scope';

type Unit = 'scenarios' | 'executions';

const HEADS: Readonly<Record<Unit, { readonly noneJudged: MessageKey; readonly noneLeft: MessageKey; readonly covers: MessageKey }>> = {
  scenarios: { noneJudged: 'effects.scope.noneJudged.scenarios', noneLeft: 'effects.scope.noneLeft.scenarios', covers: 'effects.scope.covers.scenarios' },
  executions: { noneJudged: 'effects.scope.noneJudged.executions', noneLeft: 'effects.scope.noneLeft.executions', covers: 'effects.scope.covers.executions' },
};

const REASONS: Readonly<Record<UnjudgedReason, MessageKey>> = {
  notPassed: 'effects.scope.reason.notPassed',
  eventReceived: 'effects.scope.reason.eventReceived',
  notOneUseCase: 'effects.scope.reason.notOneUseCase',
  formerStep: 'effects.scope.reason.formerStep',
  noAct: 'effects.scope.reason.noAct',
};

/**
 * The lines that say on how many executions the finding on unverified effects bears, and the rules that set the others
 * apart. Empty when every execution was judged: the finding then reads as wide as it is. Empty too when the only ones
 * set apart did not pass: a scenario that fails is seen without it, and the line would be read at every red run.
 */
export function effectsScopeLines(scope: EffectsScope, anythingLeft: boolean, translate: Translate<MessageKey>): string[] {
  if (scope.reasons.every((reason) => reason === 'notPassed')) return [];
  const unit: Unit = scope.executions === scope.scenarios ? 'scenarios' : 'executions';
  const said = [headOf(scope, anythingLeft, unit, translate), ...scope.reasons.map((reason) => translate(REASONS[reason]))].join(' ');
  return unit === 'executions' ? [said, `  ${translate('effects.scope.ways')}`] : [said];
}

function headOf(scope: EffectsScope, anythingLeft: boolean, unit: Unit, translate: Translate<MessageKey>): string {
  if (scope.judged === 0) return translate(HEADS[unit].noneJudged, { count: scope.executions, total: scope.executions });
  const counts = { count: scope.judged, judged: scope.judged, total: scope.executions };
  if (anythingLeft) return translate(HEADS[unit].covers, counts);
  return `${translate(HEADS[unit].noneLeft, counts)} ${translate('effects.undeclaredRoutes')}`;
}
