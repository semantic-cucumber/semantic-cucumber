import type { MessageKey, Translate } from '../../../i18n';
import { FeatureDomains } from '../../../analysis/sources/feature-domains';
import { unknownDomainTagKeys, type UnknownDomainTagKey } from '../../../model/judgements/project/coverage/domain-tag-keys';
import type { CheckWarning } from './check-report';

export function domainTagKeysWarning(
  features: readonly string[],
  project: string,
  domainTags: Readonly<Record<string, readonly string[]>>,
  translate: Translate<MessageKey>,
): CheckWarning | undefined {
  const unknown = unknownDomainTagKeys(domainTags, new FeatureDomains(features, project).names());
  if (unknown.length === 0) return undefined;
  const count = unknown.length;
  return {
    text: [translate('check.domainTagKeys', { count }), ...unknown.map((key) => keyLine(key, translate)), translate('check.domainTagKeys.remedy')].join('\n'),
    summary: translate('check.problem.domainTagKeys', { count }),
  };
}

function keyLine({ key, tags, closest }: UnknownDomainTagKey, translate: Translate<MessageKey>): string {
  const listed = tags.join(', ');
  return closest === undefined ? translate('check.domainTagKeys.key', { key, tags: listed }) : translate('check.domainTagKeys.keyClosest', { key, tags: listed, closest });
}
