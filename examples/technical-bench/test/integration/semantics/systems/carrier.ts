import { Operation, Systems } from '@semantic-cucumber/system';

const getAToken = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });

/** The carrier, as the service asks it for a token: on a mock server of its own, apart from the other two. */
export const carrier = Systems.ExternalAPI.create({ backend: 'carrier', name: 'tokens', operations: { getToken: getAToken } });
