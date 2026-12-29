import { Then, When, within } from '@semantic-cucumber/cucumber';
import { DeskPage } from '../semantics/pages/desk.page.ts';

When.ActorInteractsWithUI('a {visitor} opens the desk', ({ visitor }) => visitor.navigate('/'));

When.ActorInteractsWithUI('the {visitor} lends {book:string}', async ({ visitor, book }) => {
  await visitor.fill(DeskPage.title, book);
  await visitor.click(DeskPage.lend);
});

Then.Fact('the desk lists a loan of {book:string}').shown(DeskPage.loans, within('5s'), (rows, { book }) => rows.should.contain({ book }));

Then.Fact('the desk lists no loan').shown(DeskPage.loans, (rows) => rows.should.beEmpty());
