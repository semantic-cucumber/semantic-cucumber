import { Operation, Systems } from '@semantic-cucumber/system';

const getAToken = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });

// The baseline mapping that answers it: its journal is read by that name, which outlives a reload of the mappings.
export const CATALOG_NOTICE_STUB = 'catalog-notice';

const postANotice = Operation.command({ description: 'Post a notice', match: { method: 'POST', path: '/notices' }, stub: CATALOG_NOTICE_STUB });

const withdrawANotice = Operation.command({ description: 'Withdraw a notice', match: { method: 'DELETE', path: '/notices/:text' } });

const revokeTheToken = Operation.command({ description: 'Revoke the token', match: { method: 'POST', path: '/oauth/revoke' } });

class Catalog extends Systems.ExternalApi.with({ backend: 'catalog', name: 'tokens', operations: { getToken: getAToken, revokeToken: revokeTheToken, postNotice: postANotice, withdrawNotice: withdrawANotice } }) {
  noticeStubCalls() {
    return this.driver.recorded(CATALOG_NOTICE_STUB);
  }
}

/** The catalog: a token on the same route as the payment provider's, and the notices the service posts and withdraws. */
export const catalog = Catalog.create();
