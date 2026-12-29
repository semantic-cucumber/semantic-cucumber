import { Operation, Systems } from '@semantic-cucumber/system';

const photo = Operation.query({
  description: 'Read a photo',
  match: { method: 'GET', path: '/api/photos/:id' },
});

export const photosApi = Systems.ExternalApi.create({ name: 'photos', operations: { photo } });
