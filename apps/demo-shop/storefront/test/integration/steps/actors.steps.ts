import { Given } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

// A customer is signed in by default: the phrase only says so, the library sets the session at the first gesture.
Given.ActorSignedIn('the {actor} is signed in');

Given.ActorHasRoles('the {actor} is signed in as a merchandiser', ['merchandiser']);

Given.ActorSignedOut('the {actor} is signed out');

Given.ActorHasInvalidCredentials("the {customer}'s session has expired", 'expired session', ({ customer }) => customer.expireSession());
