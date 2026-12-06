import { defineParameterType } from '@cucumber/cucumber';

defineParameterType({
  name: 'actor',
  regexp: /the visitor|[A-Z][a-z]+/,
  transformer: (name: string) => name,
});
