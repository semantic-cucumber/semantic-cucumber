import { createActor, Given, When } from '@semantic-cucumber/cucumber';

import {
  announce,
  askForQuote,
  createItem,
  deleteItem,
  discardDocument,
  fileDocument,
  greet,
  ping,
  raiseAlert,
  renameItem,
  reserveItem,
  retitleDocument,
  writeJournal,
  writeNote,
} from '../semantics/domains/effects/use-cases';
import { benchDocs } from '../semantics/systems/bench-docs';
import { benchDb } from '../semantics/systems/bench.db';

Given.Actor('{actorName} is an {actorType}', ({ actorName: name, actorType: type }) => createActor(name, type));

Given.Fact('the item {id:string} named {name:string} exists').applyIn(benchDb, (db, { id, name }) => db.tables.items.insert({ id, name }));

Given.Fact('the document {id:string} named {name:string} is filed').applyIn(benchDocs, (docs, { id, name }) => docs.collections.shelved.insert({ id, name }));

// Every act has a twin the bench withholds: the same call, which the service answers without producing its effect.
When.ActorPerforms('the {operator} creates the item {id:string} named {name:string}', ({ operator, id, name }) => operator.performs(createItem, { id, name }));
When.ActorPerforms('the {operator} creates the item {id:string} named {name:string}, which the bench withholds', ({ operator, id, name }) =>
  operator.performs(createItem, { id, name, withheld: true }),
);

When.ActorPerforms('the {operator} renames the item {id:string} to {name:string}', ({ operator, id, name }) => operator.performs(renameItem, { id, name }));
When.ActorPerforms('the {operator} renames the item {id:string} to {name:string}, which the bench withholds', ({ operator, id, name }) =>
  operator.performs(renameItem, { id, name, withheld: true }),
);

When.ActorPerforms('the {operator} deletes the item {id:string}', ({ operator, id }) => operator.performs(deleteItem, { id }));
When.ActorPerforms('the {operator} deletes the item {id:string}, which the bench withholds', ({ operator, id }) => operator.performs(deleteItem, { id, withheld: true }));

When.ActorPerforms('the {operator} writes {entry:string} in the journal', ({ operator, entry }) => operator.performs(writeJournal, { entry }));
When.ActorPerforms('the {operator} writes {entry:string} in the journal, which the bench withholds', ({ operator, entry }) =>
  operator.performs(writeJournal, { entry, withheld: true }),
);

When.ActorPerforms('the {operator} announces the item {id:string}', ({ operator, id }) => operator.performs(announce, { id }));
When.ActorPerforms('the {operator} announces the item {id:string}, which the bench withholds', ({ operator, id }) => operator.performs(announce, { id, withheld: true }));

When.ActorPerforms('the {operator} asks for a quote of the item {id:string}', ({ operator, id }) => operator.performs(askForQuote, { item: id }));
When.ActorPerforms('the {operator} asks for a quote of the item {id:string}, which the bench withholds', ({ operator, id }) =>
  operator.performs(askForQuote, { item: id, withheld: true }),
);

When.ActorPerforms('the {operator} reserves the item {id:string}', ({ operator, id }) => operator.performs(reserveItem, { item: id }));
When.ActorPerforms('the {operator} reserves the item {id:string}, which the bench withholds', ({ operator, id }) => operator.performs(reserveItem, { item: id, withheld: true }));

When.ActorPerforms('the {operator} files the document {id:string} named {name:string}', ({ operator, id, name }) => operator.performs(fileDocument, { id, name }));
When.ActorPerforms('the {operator} files the document {id:string} named {name:string}, which the bench withholds', ({ operator, id, name }) =>
  operator.performs(fileDocument, { id, name, withheld: true }),
);

When.ActorPerforms('the {operator} retitles the document {id:string} to {name:string}', ({ operator, id, name }) => operator.performs(retitleDocument, { id, name }));
When.ActorPerforms('the {operator} retitles the document {id:string} to {name:string}, which the bench withholds', ({ operator, id, name }) =>
  operator.performs(retitleDocument, { id, name, withheld: true }),
);

When.ActorPerforms('the {operator} discards the document {id:string}', ({ operator, id }) => operator.performs(discardDocument, { id }));
When.ActorPerforms('the {operator} discards the document {id:string}, which the bench withholds', ({ operator, id }) =>
  operator.performs(discardDocument, { id, withheld: true }),
);

When.ActorPerforms('the {operator} notes {entry:string}', ({ operator, entry }) => operator.performs(writeNote, { entry }));
When.ActorPerforms('the {operator} notes {entry:string}, which the bench withholds', ({ operator, entry }) => operator.performs(writeNote, { entry, withheld: true }));

When.ActorPerforms('the {operator} raises the alert {id:string}', ({ operator, id }) => operator.performs(raiseAlert, { id }));
When.ActorPerforms('the {operator} raises the alert {id:string}, which the bench withholds', ({ operator, id }) => operator.performs(raiseAlert, { id, withheld: true }));

When.ActorPerforms('the {operator} pings {id:string} live', ({ operator, id }) => operator.performs(ping, { id }));
When.ActorPerforms('the {operator} pings {id:string} live, which the bench withholds', ({ operator, id }) => operator.performs(ping, { id, withheld: true }));

When.ActorPerforms('the {operator} greets {name:string} at {to:string}', ({ operator, name, to }) => operator.performs(greet, { to, name }));
When.ActorPerforms('the {operator} greets {name:string} at {to:string}, which the bench withholds', ({ operator, name, to }) =>
  operator.performs(greet, { to, name, withheld: true }),
);

// The same acts, their effect produced after the service answered.
When.ActorPerforms('the {operator} raises the alert {id:string} late', ({ operator, id }) => operator.performs(raiseAlert, { id, withheld: false, late: true }));
When.ActorPerforms('the {operator} raises the alert {id:string} late, which the bench withholds', ({ operator, id }) =>
  operator.performs(raiseAlert, { id, withheld: true, late: true }),
);

When.ActorPerforms('the {operator} pings {id:string} live late', ({ operator, id }) => operator.performs(ping, { id, withheld: false, late: true }));
When.ActorPerforms('the {operator} pings {id:string} live late, which the bench withholds', ({ operator, id }) => operator.performs(ping, { id, withheld: true, late: true }));

When.ActorPerforms('the {operator} greets {name:string} at {to:string} late', ({ operator, name, to }) => operator.performs(greet, { to, name, withheld: false, late: true }));
When.ActorPerforms('the {operator} greets {name:string} at {to:string} late, which the bench withholds', ({ operator, name, to }) =>
  operator.performs(greet, { to, name, withheld: true, late: true }),
);
