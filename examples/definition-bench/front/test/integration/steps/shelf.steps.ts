import { When } from '@semantic-cucumber/cucumber';

import { dismissTheLateWelcome, dismissTheWelcome, finish, greetAgain, greetAgainLate, rememberTheLamp, save, showTheLamp } from '../semantics/domains/shelf/use-cases';

// Every act has a twin the bench withholds: the same page opened, its button left alone.
When.ActorPerforms('the {visitor} shows the lamp', ({ visitor }) => visitor.performs(showTheLamp, {}));
When.ActorPerforms('the {visitor} shows the lamp, which the bench withholds', ({ visitor }) => visitor.performs(showTheLamp, { withheld: true }));

When.ActorPerforms('the {visitor} saves', ({ visitor }) => visitor.performs(save, {}));
When.ActorPerforms('the {visitor} saves, which the bench withholds', ({ visitor }) => visitor.performs(save, { withheld: true }));

When.ActorPerforms('the {visitor} dismisses the welcome', ({ visitor }) => visitor.performs(dismissTheWelcome, {}));
When.ActorPerforms('the {visitor} dismisses the welcome, which the bench withholds', ({ visitor }) => visitor.performs(dismissTheWelcome, { withheld: true }));

When.ActorPerforms('the {visitor} is greeted again', ({ visitor }) => visitor.performs(greetAgain, {}));
When.ActorPerforms('the {visitor} is greeted again, which the bench withholds', ({ visitor }) => visitor.performs(greetAgain, { withheld: true }));

When.ActorPerforms('the {visitor} remembers the lamp', ({ visitor }) => visitor.performs(rememberTheLamp, {}));
When.ActorPerforms('the {visitor} remembers the lamp, which the bench withholds', ({ visitor }) => visitor.performs(rememberTheLamp, { withheld: true }));

When.ActorPerforms('the {visitor} finishes', ({ visitor }) => visitor.performs(finish, {}));
When.ActorPerforms('the {visitor} finishes, which the bench withholds', ({ visitor }) => visitor.performs(finish, { withheld: true }));

When.ActorPerforms('the {visitor} dismisses the late welcome', ({ visitor }) => visitor.performs(dismissTheLateWelcome, {}));
When.ActorPerforms('the {visitor} dismisses the late welcome, which the bench withholds', ({ visitor }) => visitor.performs(dismissTheLateWelcome, { withheld: true }));

When.ActorPerforms('the {visitor} is greeted again late', ({ visitor }) => visitor.performs(greetAgainLate, {}));
When.ActorPerforms('the {visitor} is greeted again late, which the bench withholds', ({ visitor }) => visitor.performs(greetAgainLate, { withheld: true }));
