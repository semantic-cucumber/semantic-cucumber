import assert from 'node:assert/strict';

import { Given, Then, When } from '@semantic-cucumber/cucumber';

import {
  askForAllTokens,
  askForCarrierToken,
  askForCarrierTokenIfAny,
  askForTokens,
  downloadInvoice,
  exportOrders,
  importCsv,
  readLatestExport,
  readEchoWithHeader,
  readEchoWithQuery,
  readOpeningHours,
  readPreferences,
  renewCatalogToken,
  uploadFile,
} from '../semantics/domains/http/use-cases';
import { catalog } from '../semantics/systems/catalog';
import { payments } from '../semantics/systems/payments';
import { carrier } from '../semantics/systems/carrier';

// Gherkin keeps "\n" as two characters; the phrases write line breaks that way.
function withLineBreaks(text: string): string {
  return text.replaceAll('\\n', '\n');
}

When.ActorPerforms('{actor} reads the echo with the query {query:string}', ({ actor, query }) =>
  actor.performs(readEchoWithQuery, { query }),
);

// Played by the @failing-way scenario alone: a way is replayed in the first played scenario using its phrase, so a shared phrase would turn the ordinary run red.
When.ActorPerforms('{actor} reads the echo with the query {query:string} by one of its ways', 'the query as asked', ({ actor, query }) =>
  actor.performs(readEchoWithQuery, { query }),
).via('a lost query, failing on purpose', ({ actor }) => actor.performs(readEchoWithQuery, { query: 'page=0' }));

When.ActorPerforms('{actor} reads the echo with the header {name:string} set to {value:string}', ({ actor, name, value }) =>
  actor.performs(readEchoWithHeader, { name, value }),
);

When.ActorPerforms('{actor} reads the opening hours', ({ actor }) => actor.performs(readOpeningHours));

When.ActorPerforms('{actor} reads the preferences', ({ actor }) => actor.performs(readPreferences));

When.ActorPerforms('{actor} exports the orders', ({ actor }) => actor.performs(exportOrders));

When.ActorPerforms('{actor} downloads the invoice', ({ actor }) => actor.performs(downloadInvoice));

When.ActorPerforms('{actor} imports the CSV {csv:string}', ({ actor, csv }) => actor.performs(importCsv, { csv: withLineBreaks(csv) }));

When.ActorPerforms('{actor} uploads the file {name:string} containing {content:string}', ({ actor, name, content }) =>
  actor.performs(uploadFile, { name, content }),
);

Then.HttpStatus('{actor} receives {int}');

Then.Result('the service received from {actor} the query parameter {name:string} set to {value:string}').of(readEchoWithQuery, (result, { name, value }) =>
  result.should.match({ body: { query: { [name]: value } } }),
);

Then.Result('the service received from {actor} the header {name:string} set to {value:string}').of(readEchoWithHeader, (result, { name, value }) =>
  result.should.match({ body: { headers: { [name]: value } } }),
);

// In the order the service set them: a comparison of the list as a field would not see two cookies swapped.
Then.Result('{actor} is given the cookies:').of(readPreferences, (result, { table }) =>
  result.headers.should.satisfy((headers) => assert.deepEqual(headers['set-cookie'], table.hashes().map(({ cookie }) => cookie))),
);

When.ActorPerforms('{actor} asks for the latest export', ({ actor }) => actor.performs(readLatestExport));

Then.Result('{actor} is sent to {location:string}').of(readLatestExport, (result, { location }) => result.should.match({ headers: { location } }));

Then.Result('{actor} is given the text {text:string}').of(exportOrders, (result, { text }) => result.should.match({ body: withLineBreaks(text) }));

Then.Result('{actor} is given {size:int} bytes starting with {start:string}').of(downloadInvoice, (result, { size, start }) =>
  result.should.satisfy(({ body }) => {
    assert.ok(body instanceof Uint8Array, `expected bytes, got ${typeof body}`);
    assert.equal(body.length, size);
    assert.equal(new TextDecoder().decode(body.subarray(0, start.length)), start);
  }),
);

Then.Result('the bytes {from:int} to {to:int} of the invoice {actor} is given are {hex:string}').of(downloadInvoice, (result, { from, to, hex }) =>
  result.should.satisfy(({ body }) =>
    assert.deepEqual(
      [...body.subarray(from, to + 1)],
      hex.split(' ').map((byte) => Number.parseInt(byte, 16)),
    ),
  ),
);

Then.Result('the service received from {actor} the text {text:string} as {type:string}').of(importCsv, (result, { text, type }) =>
  result.body.should.match({ text: withLineBreaks(text), contentType: type }),
);

Then.Result('the service received from {actor} the file {name:string} of type {type:string} containing {content:string}').of(
  uploadFile,
  (result, { name, type, content }) => result.body.files.should.containExactly([{ field: 'file', name, type, text: content }]),
);

Then.Result('the service received from {actor} the field {name:string} set to {value:string}').of(uploadFile, (result, { name, value }) =>
  result.body.fields.should.match({ [name]: value }),
);

function handsTheToken(getToken: typeof catalog.getToken, token: string): Promise<void> {
  return getToken.succeedsWith(200, { access_token: token });
}

Given.Fact('the catalog hands the token {token:string}').applyIn(catalog.getToken, (getToken, { token }) => handsTheToken(getToken, token));

Given.Fact('the payment provider hands the token {token:string}').applyIn(payments.getToken, (getToken, { token }) => handsTheToken(getToken, token));

When.ActorPerforms('{actor} asks for both tokens', ({ actor }) => actor.performs(askForTokens));

Given.Fact('the carrier hands the token {token:string}').applyIn(carrier.getToken, (getToken, { token }) => handsTheToken(getToken, token));

When.ActorPerforms('{actor} asks for every token', ({ actor }) => actor.performs(askForAllTokens));

When.ActorPerforms('{actor} asks for the carrier token', ({ actor }) => actor.performs(askForCarrierToken));

Then.Result('{actor} is given the tokens {catalogToken:string}, {paymentsToken:string} and {carrierToken:string}').of(askForAllTokens, (result, { catalogToken, paymentsToken, carrierToken }) =>
  result.body.should.equal({ catalog: catalogToken, payments: paymentsToken, carrier: carrierToken }),
);

When.ActorPerforms('{actor} asks for the carrier token, if it hands any', ({ actor }) => actor.performs(askForCarrierTokenIfAny));

Then.Result('{actor} is given no carrier token').of(askForCarrierTokenIfAny, (result) => result.body.should.equal({ carrier: null }));

Then.Result('{actor} is given the carrier token {carrierToken:string}').of(askForCarrierToken, (result, { carrierToken }) =>
  result.body.should.equal({ carrier: carrierToken }),
);

Then.Result('{actor} is given the tokens {catalogToken:string} and {paymentsToken:string}').of(askForTokens, (result, { catalogToken, paymentsToken }) =>
  result.body.should.equal({ catalog: catalogToken, payments: paymentsToken }),
);

Given.Fact('the catalog revokes tokens').applyIn(catalog.revokeToken, (revokeToken) => revokeToken.succeedsWith(200));

Given.Fact('the catalog hands the token {token:string} once one is revoked').applyIn(catalog.getToken, (getToken, { token }) =>
  getToken.after(catalog.revokeToken).succeedsWith(200, { access_token: token }),
);

When.ActorPerforms('{actor} renews the catalog token', ({ actor }) => actor.performs(renewCatalogToken));

Then.Result('{actor} is given the token {before:string} then {after:string}').of(renewCatalogToken, (result, { before, after }) =>
  result.body.should.equal({ before, after }),
);
