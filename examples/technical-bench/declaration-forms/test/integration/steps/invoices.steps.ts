import { Given, Then } from '@semantic-cucumber/cucumber';

import { mailbox } from '../semantics/systems/invoice-mail';
import { ledger } from '../semantics/systems/invoices';

Then.Fact('an invoice is recorded for {sku:string}').createdIn(ledger.tables.rows, (created, { sku }) => created.should.contain({ sku }));

Given.Fact('no invoice mail can leave').applyIn(mailbox, (mail) => mail.unavailable());
Then.Fact('an invoice mail is posted').sent(mailbox, (sent) => sent.should.match({}));
