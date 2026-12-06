import { UseCases } from '@semantic-cucumber/cucumber';

export const borrowBook = UseCases.create({
  description: 'Borrow a book',
  http: {
    route: { method: 'POST', path: '/loans' },
    access: 'authenticated',
    exec: (http, { book }: { book: string }) => http.call({ body: { book } }),
  },
});
