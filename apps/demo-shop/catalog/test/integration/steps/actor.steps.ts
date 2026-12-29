import { Actors, Given } from '@semantic-cucumber/cucumber';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

Given.ActorSignedOut('{actor} is not signed in');
