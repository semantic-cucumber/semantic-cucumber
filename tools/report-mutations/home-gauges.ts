import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { HomeGauge } from '../../packages/cucumber/src/report/pages/run-report/back/home/header/home-header-view';
import { homeViewOf } from '../../packages/cucumber/src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';

/** A gauge of the home of a back run, as the page draws it: its fraction and the gap written under it. */
export function homeGaugeShown<Kind extends HomeGauge['kind']>(model: ReportModel, kind: Kind): Extract<HomeGauge, { kind: Kind }> | undefined {
  return homeViewOf(upgradedModelOf(model)).header.gauges.find((gauge): gauge is Extract<HomeGauge, { kind: Kind }> => gauge.kind === kind);
}
