import { NO_DOMAIN } from '../../../analysis/sources/feature-domains';
import type { ViewText } from '../../../support/view-text';
import { usePageContext } from '../../shell/start/page-context';
import { readableLabel } from './labels';

/** A domain as the reader reads it; the scenarios of no domain under the catalog's name for them. */
export function domainText(domain: string, readable: (domain: string) => ViewText): ViewText {
  return domain === NO_DOMAIN ? { key: 'events.noDomain' } : readable(domain);
}

export function useDomainLabel(): (domain: string) => string {
  const { translate } = usePageContext();
  return (domain) => translate(domainText(domain, readableLabel));
}
