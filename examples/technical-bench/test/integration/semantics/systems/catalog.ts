import { Operation, Systems } from '@semantic-cucumber/system';

const getAToken = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });

// The baseline mapping that answers it: `all()` reads that stub's journal by its name.
export const CATALOG_NOTICE_STUB = 'catalog-notice';

const postANotice = Operation.command({ description: 'Post a notice', match: { method: 'POST', path: '/notices' }, stub: CATALOG_NOTICE_STUB });

/** The catalog, as the service asks it for a token: the same route as the payment provider's. */
export const catalog = Systems.ExternalAPI.create({ backend: 'catalog', name: 'tokens', operations: { getToken: getAToken, postNotice: postANotice } });
