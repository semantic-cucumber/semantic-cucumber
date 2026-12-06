import { Given, immediately, Then, When } from '@semantic-cucumber/cucumber';
import { borrowBook } from '../semantics/domains/lending/use-cases.ts';
import { libraryDb } from '../semantics/domains/lending/views/loans.db.ts';

Given.Fact('{book:string} is already lent to {member:word}').applyIn(libraryDb, (db, { book, member }) =>
  db.lend(book, member),
);

When.ActorPerforms('{actor} borrows {book:string}', ({ actor: member, book }) => member.performs(borrowBook, { book }));

Then.HttpStatus('{actor} receives {int}');

Then.Fact('a loan of {book:string} is recorded for {actor}')
  .createdIn(
    libraryDb.tables.loans,
    (created, { book, actor: member }) => created.should.contain({ book, member: member.name }),
  );

Then.Fact('no loan is recorded').not.changedIn(libraryDb.tables.loans, immediately());
