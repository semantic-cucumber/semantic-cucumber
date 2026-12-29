import { Then, UI, When, within } from '@semantic-cucumber/cucumber';

import { BoxesPage, FieldsPage, ListsPage, RadiosPage, RemovalsPage, SignInPage, StatesPage, WishlistPage, OrdersPage } from '../semantics/pages/forms.page';

// Joined at run time, so that no source the report may quote holds the passwords whole.
const PASSWORD = ['zebra', 'Horse', '2718'].join('-');
const PASSWORD_SHOWN = ['otter', 'Lamp', '1618'].join('-');
const PASSWORD_LOCKED = ['heron', 'Cloud', '3141'].join('-');

When.ActorInteractsWithUI('{actor} chooses {option:string} as the size', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.size, option);
});
When.ActorInteractsWithUI('{actor} chooses {option:string} as the speed', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.speed, option);
});
When.ActorInteractsWithUI('{actor} rates it {option:string}', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.rating, option);
});
When.ActorInteractsWithUI('{actor} gives her mood {option:string}', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.mood, option);
});
When.ActorInteractsWithUI('{actor} chooses {option:string} as the colour', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.colour, option);
});
When.ActorInteractsWithUI('{actor} chooses {option:string} as the plan', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.plan, option);
});
When.ActorInteractsWithUI('{actor} chooses {option:string} as the region', async ({ actor, option }) => {
  await actor.open(RadiosPage);
  await actor.choose(RadiosPage.region, option);
});

Then.Fact('the size {option:string} is chosen').shown(RadiosPage.size, within('5s'), (group, { option }) => group.should.haveChosen(option));
Then.Fact('the speed {option:string} is chosen').shown(RadiosPage.speed, within('5s'), (group, { option }) => group.should.haveChosen(option));
Then.Fact('the rating {option:string} is chosen').shown(RadiosPage.rating, within('5s'), (group, { option }) => group.should.haveChosen(option));
Then.Fact('the colour {option:string} is chosen').shown(RadiosPage.colour, within('5s'), (group, { option }) => group.should.haveChosen(option));
Then.Fact('the plan {option:string} is chosen').shown(RadiosPage.plan, within('5s'), (group, { option }) => group.should.haveChosen(option));
Then.Fact('the colours read as offered').shown(RadiosPage.colour, within('5s'), (group) =>
  group.should.match({
    label: 'Colour',
    options: [
      { value: 'Red', label: 'Red' },
      { value: 'Blue', label: 'Blue' },
    ],
  }),
);
Then.Fact('the plan can be chosen').shown(RadiosPage.plan, within('5s'), (group) => group.should.beEnabled());
Then.Fact('the region cannot be chosen').shown(RadiosPage.region, within('5s'), (group) => group.should.beDisabled());

When.ActorInteractsWithUI('{actor} chooses cheese and ham as toppings', async ({ actor }) => {
  await actor.open(ListsPage);
  await actor.choose(ListsPage.toppings, ['cheese', 'ham']);
});
When.ActorInteractsWithUI('{actor} asks for the {option:string} delivery', async ({ actor, option }) => {
  await actor.open(ListsPage);
  await actor.choose(UI.by.label('Delivery'), option);
});
Then.Fact('the toppings are cheese and ham').shown(ListsPage.toppings, within('5s'), (list) => list.should.haveChosen(['cheese', 'ham']));
Then.Fact('the delivery {option:string} is chosen').shown(ListsPage.delivery, within('5s'), (list, { option }) => list.should.haveChosen(option));

When.ActorInteractsWithUI('{actor} opens the radios', ({ actor }) => actor.open(RadiosPage));

When.ActorInteractsWithUI('{actor} opens the controls', ({ actor }) => actor.open(StatesPage));

Then.Fact('sending is not offered').shown(StatesPage.send, within('2s'), (button) => button.should.beDisabled());
Then.Fact('publishing is not offered').shown(StatesPage.publish, within('2s'), (button) => button.should.beDisabled());
Then.Fact('resetting is not offered').shown(StatesPage.reset, within('2s'), (button) => button.should.beDisabled());
Then.Fact('exporting is not offered').shown(StatesPage.exportLink, within('2s'), (button) => button.should.beDisabled());
Then.Fact('archiving is offered').shown(StatesPage.archive, within('2s'), (button) => button.should.beEnabled());
Then.Fact('help is offered').shown(StatesPage.help, within('2s'), (button) => button.should.beEnabled());
Then.Fact('applying is not offered').shown(StatesPage.apply, within('2s'), (button) => button.should.beDisabled());
Then.Fact('the code cannot be typed').shown(StatesPage.code, within('2s'), (field) => field.should.beDisabled());
Then.Fact('renaming is not offered').shown(StatesPage.rename, within('2s'), (button) => button.should.beDisabled());
Then.Fact('duplicating is offered').shown(StatesPage.duplicate, within('2s'), (button) => button.should.beEnabled());
Then.Fact('sharing is not offered').shown(StatesPage.share, within('2s'), (button) => button.should.beDisabled());

When.ActorInteractsWithUI('{actor} signs in with her password', async ({ actor }) => {
  await actor.open(SignInPage);
  await actor.fill(SignInPage.user, actor.name);
  await actor.fill(SignInPage.password, PASSWORD);
  await actor.click(SignInPage.signIn);
});
When.ActorInteractsWithUI('{actor} types her password and shows it', async ({ actor }) => {
  await actor.open(SignInPage);
  await actor.fill(SignInPage.password, PASSWORD_SHOWN);
  await actor.click(SignInPage.showPassword);
});
When.ActorInteractsWithUI('{actor} types her password in a locked field', async ({ actor }) => {
  await actor.open(SignInPage, {}, { query: { locked: 1 } });
  await actor.fill(SignInPage.password, PASSWORD_LOCKED);
});

Then.Fact('the page welcomes {name:string}').shown(SignInPage.greeting, within('5s'), (shown, { name }) => shown.should.contain({ text: `Welcome ${name}` }));
Then.Fact('the password reads masked').shown(SignInPage.password, within('5s'), (field) => field.should.match({ value: '••••••••' }));
Then.Fact('the password reads as typed').shown(SignInPage.password, within('5s'), (field) => field.should.match({ value: PASSWORD_SHOWN }));

When.ActorInteractsWithUI('{actor} subscribes to the newsletter', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.check(BoxesPage.newsletter);
});
When.ActorInteractsWithUI('{actor} asks not to be remembered', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.uncheck(BoxesPage.rememberMe);
});
When.ActorInteractsWithUI('{actor} accepts the terms', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.check(BoxesPage.terms);
});
When.ActorInteractsWithUI('{actor} turns the alerts on', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.check(BoxesPage.alerts);
});
When.ActorInteractsWithUI('{actor} turns the digest on', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.check(BoxesPage.digest);
});
When.ActorInteractsWithUI('{actor} turns the digest off', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.uncheck(BoxesPage.digest);
});
When.ActorInteractsWithUI('{actor} turns the dark mode on and the sound off', async ({ actor }) => {
  await actor.open(BoxesPage);
  await actor.check(BoxesPage.darkMode);
  await actor.uncheck(BoxesPage.sound);
});

Then.Fact('the newsletter is ticked').shown(BoxesPage.newsletter, within('5s'), (box) => box.should.beChecked());
Then.Fact('remember me is unticked').shown(BoxesPage.rememberMe, within('5s'), (box) => box.should.beUnchecked());
Then.Fact('the dark mode is on').shown(BoxesPage.darkMode, within('5s'), (box) => box.should.beChecked());
Then.Fact('the terms are accepted').shown(BoxesPage.terms, within('5s'), (box) => box.should.beChecked());
Then.Fact('the alerts are on').shown(BoxesPage.alerts, within('5s'), (box) => box.should.beChecked());
Then.Fact('the digest is on').shown(BoxesPage.digest, within('5s'), (box) => box.should.beChecked());
Then.Fact('the digest is off').shown(BoxesPage.digest, within('5s'), (box) => box.should.beUnchecked());
Then.Fact('the sound is off').shown(BoxesPage.sound, within('5s'), (box) => box.should.beUnchecked());

When.ActorInteractsWithUI('{actor} validates the address with the reference {reference:string}', async ({ actor, reference }) => {
  await actor.open(FieldsPage);
  await actor.fill(FieldsPage.reference, reference);
  await actor.click(FieldsPage.validate);
});
When.ActorInteractsWithUI('{actor} types the pin {pin:string} and moves on', async ({ actor, pin }) => {
  await actor.open(FieldsPage);
  await actor.fill(FieldsPage.pin, pin);
  await actor.click(FieldsPage.next);
});
When.ActorInteractsWithUI('{actor} opens the fields', ({ actor }) => actor.open(FieldsPage));

Then.Fact('the city is refused: {message:string}').shown(FieldsPage.city, within('5s'), (field, { message }) => field.should.beInvalid(message));
Then.Fact('the city is refused').shown(FieldsPage.city, within('5s'), (field) => field.should.beInvalid());
Then.Fact('the reference is refused: {message:string}').shown(FieldsPage.reference, within('5s'), (field, { message }) => field.should.beInvalid(message));
Then.Fact('the pin is refused').shown(FieldsPage.pin, within('5s'), (field) => field.should.beInvalid());
Then.Fact('the pin is not refused yet').shown(FieldsPage.pin, within('2s'), (field) => field.should.match({ invalid: false, value: '' }));

When.ActorInteractsWithUI('{actor} opens the rows', ({ actor }) => actor.open(RemovalsPage));

Then.Fact('removing is not offered').shown(RemovalsPage.remove, within('2s'), (button) => button.should.beDisabled());
Then.Fact('the remove button is shown').shown(RemovalsPage.remove, within('2s'));
Then.Fact('the rows are shown').shown(RemovalsPage.rows, within('2s'));
Then.Fact('{count:int} rows are shown').shown(RemovalsPage.rows, within('2s'), (rows, { count }) => rows.should.haveCount(count));

When.ActorInteractsWithUI('{actor} opens the wishlist', ({ actor }) => actor.open(WishlistPage));
Then.Fact('the wishlist shows its products').shown(WishlistPage.products, within('2s'));
When.ActorInteractsWithUI('{actor} cancels the first order', async ({ actor }) => {
  await actor.open(OrdersPage);
  await actor.click(OrdersPage.orders.row({ number: 'O-1' }).cancel);
});
Then.Fact('the orders show their commands').shown(OrdersPage.orders, within('2s'));
