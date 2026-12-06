import { Operation, Systems } from '@semantic-cucumber/system';

const requestQuote = Operation.command({ description: 'Request a quote', match: { method: 'POST', path: '/pricing/quotes' } });

/** The external API the service asks for a quote. */
export const pricing = Systems.ExternalAPI.create({ backend: 'pricing', name: 'quotes', operations: { requestQuote } });
