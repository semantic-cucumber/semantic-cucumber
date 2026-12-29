import { Actors, Given } from '@semantic-cucumber/cucumber';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

Given.ActorHasProperty('{actor} speaks {language:string} from {timezone:string}', {
  name: 'language and time zone',
  establish: (actor, { language, timezone }) => actor.useLocale({ language, timezone }),
});
