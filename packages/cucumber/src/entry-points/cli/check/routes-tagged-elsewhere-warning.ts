import type { MessageKey, Translate } from '../../../i18n';
import type { CheckResult } from '../../../model/check';
import { FeatureDomains } from '../../../analysis/sources/feature-domains';
import { UseCaseIndex } from '../../../model/judgements/project/use-cases/use-case-index';
import { inventoryOf } from '../../../model/judgements/project/route-reading';
import { domainUseCasesOf, routesTaggedElsewhereOf, type DomainRoutesTaggedElsewhere } from '../../../model/judgements/project/coverage/routes-tagged-elsewhere';
import { httpRoutesInput } from '../options';
import type { CheckWarning } from './check-report';

export function routesTaggedElsewhereInCheck(result: CheckResult, root: string, project: string): DomainRoutesTaggedElsewhere[] {
  // Silent: the line naming where the routes were read would change every check of a project that reads them.
  const inventory = inventoryOf(httpRoutesInput({ root }, {}, () => undefined, result));
  if (inventory === undefined) return [];
  const domains = new FeatureDomains([...new Set(result.models.map((model) => model.feature))], project);
  const index = new UseCaseIndex(result.actions, [], domains.folders());
  return routesTaggedElsewhereOf(inventory.routes, inventory.domainTags ?? {}, domains.names(), domainUseCasesOf(result.actions, index), inventory.exclude);
}

export function routesTaggedElsewhereWarning(found: readonly DomainRoutesTaggedElsewhere[], translate: Translate<MessageKey>): CheckWarning | undefined {
  if (found.length === 0) return undefined;
  const count = found.reduce((total, domain) => total + domain.routes.length, 0);
  return { text: found.map((domain) => domainBlock(domain, translate)).join('\n\n'), summary: translate('check.problem.routesTaggedElsewhere', { count }) };
}

function domainBlock({ domain, tags, owners, routes }: DomainRoutesTaggedElsewhere, translate: Translate<MessageKey>): string {
  const said = { count: routes.length, domain, tags: tags.join(', '), owners: owners.join(', ') };
  return [
    translate(owners.length > 1 ? 'check.routesTaggedElsewhereShared' : 'check.routesTaggedElsewhere', said),
    ...routes.map((route) => translate('check.routesTaggedElsewhere.route', { method: route.method, path: route.path, useCase: route.useCase })),
    translate('check.routesTaggedElsewhere.remedy', said),
  ].join('\n');
}
