import { Operation, Systems } from '@semantic-cucumber/system';

const getAToken = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });

/** The payment provider, as the service asks it for a token: the same route as the catalog's. */
export const payments = Systems.ExternalAPI.create({ backend: 'payments', name: 'tokens', operations: { getToken: getAToken } });
