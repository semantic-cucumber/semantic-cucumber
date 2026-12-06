import { createActor, Given } from '@semantic-cucumber/cucumber';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => createActor(name, type));

Given.ActorSignedOut('{actor} is not recognised at the desk');
