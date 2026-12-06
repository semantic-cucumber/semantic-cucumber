import { Before, Then, throughout, When, within } from '@semantic-cucumber/cucumber';

import { cutLiveChannel, raiseAlert } from '../semantics/domains/push/use-cases';
import { liveChannel } from '../semantics/domains/push/views/live.push';

// A project hook runs before the library opens the channel, at the scenario's first step.
Before({ tags: '@refused-channel' }, async () => {
  const answer = await fetch(`${process.env['BENCH_URL'] ?? 'http://localhost:3910'}/live/refuse-next?api_key=bench-key`, { method: 'POST' });
  if (answer.status !== 202) throw new Error(`The bench did not agree to refuse the next live connection (${answer.status}).`);
});

When.ActorPerforms('{actor} raises the alert {text:string}', ({ actor, text }) => actor.performs(raiseAlert, { text }));

When.ActorPerforms('{actor} has the service cut its live channel', ({ actor }) => actor.performs(cutLiveChannel));

Then.Fact('the alert {text:string} is pushed').sent(liveChannel.messages.alert, within('5s'), (pushed, { text }) =>
  pushed.should.contain({ text }),
);

Then.Fact('no alert is pushed').not.sent(liveChannel.messages.alert, throughout('2s'));
