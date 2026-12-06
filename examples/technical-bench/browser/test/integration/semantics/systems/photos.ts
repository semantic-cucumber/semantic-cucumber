import { Operation, Systems } from '@semantic-cucumber/system';

const photo = Operation.query({
  description: 'Read a photo',
  match: { method: 'GET', path: '/api/photos/:id' },
});

export const photosApi = Systems.ExternalAPI.create({ name: 'photos', operations: { photo } });
