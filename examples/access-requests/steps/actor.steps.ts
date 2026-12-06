import { createActor, Given } from '@semantic-cucumber/cucumber';

// The callback must return the actor: the operation checks it, so a forgotten
// return fails here rather than one step later, far from its cause.
Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => createActor(name, type));

// A literal list, read by the analysis without running anything; the actor turns
// it into a claim of its token.
Given.ActorHasRoles('the account of {actor} is restricted', ['customerRestricted']);
