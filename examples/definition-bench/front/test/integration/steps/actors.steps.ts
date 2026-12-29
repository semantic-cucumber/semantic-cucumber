import { Given } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));
