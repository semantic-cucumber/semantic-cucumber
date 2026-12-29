import { Given, Then } from '@semantic-cucumber/cucumber';

import { mailbox } from '../semantics/systems/refund-mail';
import { ledger } from '../semantics/systems/refunds';

Then.Fact('a refund is recorded for {sku:string}').createdIn(ledger.tables.rows, (created, { sku }) => created.should.contain({ sku }));

Given.Fact('no refund mail can leave').applyIn(mailbox, (mail) => mail.unavailable());
Then.Fact('a refund mail is posted').sent(mailbox, (sent) => sent.should.match({}));
