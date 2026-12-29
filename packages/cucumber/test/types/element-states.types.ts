import { UI, Then, within, type Observed } from '../../src';

// The callback of a .shown on an element declared as one reads that element, with the checks of its kind.
const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The cart',
  elements: {
    checkOut: UI.components.button('Check out'),
    lines: UI.components.list(UI.by.css('.line')),
    help: UI.components.link('Help'),
    total: UI.components.element(UI.by.testId('total')),
    pay: UI.components.button('Pay', { fields: { label: '.label' } }),
    toasts: UI.components.toaster(UI.by.css('.toast')),
  },
});

Then.Fact('checking out is not offered').shown(CartPage.checkOut, within('5s'), (button) => button.should.beDisabled());
Then.Fact('checking out is offered').shown(CartPage.checkOut, (button) => button.should.beEnabled());
Then.Fact('checking out reads {text:string}').shown(CartPage.checkOut, (button, { text }) => button.should.match({ text }));
Then.Fact('help leads to the guide').shown(CartPage.help, (link) => link.should.match({ href: '/guide' }));
Then.Fact('checking out is shown').shown(CartPage.checkOut, within('5s'));

// A list, a block and a toaster still read every element they find.
Then.Fact('the cart holds a mug').shown(CartPage.lines, within('5s'), (rows) => rows.should.contain({ text: 'Mug' }));
Then.Fact('the total is read').shown(CartPage.total, (blocks) => blocks.should.haveCount(1));
Then.Fact('a toast is left').shown(CartPage.toasts, (toasts) => toasts.should.haveAtLeast(1));
// What appeared is a list of occurrences, whatever the element.
Then.Fact('checking out appears').appears(CartPage.checkOut, within('5s'), (buttons) => buttons.should.haveCount(1));

// A function written for what was observed of a button reads the one a .shown hands over.
declare function expectLabelled(button: Observed<{ text: string; enabled: boolean }>): void;
Then.Fact('checking out is labelled').shown(CartPage.checkOut, (button) => expectLabelled(button));
// A reading that is no object has no checks of its own: its element is read as a list.
const PayPage = UI.page({ route: '/pay', scope: UI.by.css('main'), access: 'public', description: 'Paying', elements: { pay: UI.components.button('Pay', { data: (button) => button.textContent ?? '' }) } });
Then.Fact('paying reads pay now').shown(PayPage.pay, (texts) => texts.should.containExactly(['Pay now']));

// @ts-expect-error — one element is no list.
Then.Fact('one button').shown(CartPage.checkOut, (button) => button.should.haveCount(1));
// @ts-expect-error — a function written for a list does not read one element.
Then.Fact('one button, read as a list').shown(CartPage.checkOut, (buttons: Observed<readonly { text: string; enabled: boolean }[]>) => buttons.should.beEmpty());
// @ts-expect-error — a list has no enabled state.
Then.Fact('the lines are disabled').shown(CartPage.lines, within('5s'), (rows) => rows.should.beDisabled());
// @ts-expect-error — nor a block read for its text.
Then.Fact('the total is disabled').shown(CartPage.total, (blocks) => blocks.should.beDisabled());
// @ts-expect-error — nor a button whose reading was replaced by one without the state.
Then.Fact('paying is disabled').shown(CartPage.pay, (button) => button.should.beDisabled());
// @ts-expect-error — a check returned instead of called would check nothing.
Then.Fact('checking out is closed').shown(CartPage.checkOut, (button) => button.should.beDisabled);

// A textbox has an enabled state, and an invalid one that a button has not.
const SignUpPage = UI.page({
  route: '/sign-up',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Signing up',
  elements: { email: UI.components.textbox('E-mail'), password: UI.components.textbox(UI.by.css('#password'), { error: UI.by.testId('password-error') }), send: UI.components.button('Send') },
});

Then.Fact('the e-mail is refused').shown(SignUpPage.email, within('5s'), (field) => field.should.beInvalid('Enter a valid e-mail'));
Then.Fact('the password is refused').shown(SignUpPage.password, (field) => field.should.beInvalid());
Then.Fact('the e-mail can be typed').shown(SignUpPage.email, (field) => field.should.beEnabled());
Then.Fact('the e-mail is refused: {message:string}').shown(SignUpPage.email, within('5s'), (field, { message }) => field.should.beInvalid(message));
Then.Fact('the e-mail is kept').shown(SignUpPage.email, (field) => field.should.match({ value: 'ada@example.com' }));
Then.Fact('the e-mail is refused, said asynchronously').shown(SignUpPage.email, async (field) => field.should.beInvalid());

// @ts-expect-error — a button is never invalid.
Then.Fact('sending is refused').shown(SignUpPage.send, (button) => button.should.beInvalid());
// @ts-expect-error — the error of a textbox is designated by a locator, never by its text.
UI.components.textbox('E-mail', { error: 'Enter a valid e-mail' });

// A checkbox has a checked state and an enabled one.
const PreferencesPage = UI.page({
  route: '/preferences',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The preferences',
  elements: { giftWrap: UI.components.checkbox('Gift wrapping'), darkMode: UI.components.checkbox(UI.by.role('switch', 'Dark mode')), save: UI.components.button('Save'), nickname: UI.components.textbox('Nickname') },
});

Then.Fact('gift wrapping is ticked').shown(PreferencesPage.giftWrap, within('5s'), (box) => box.should.beChecked());
Then.Fact('dark mode is off').shown(PreferencesPage.darkMode, (box) => box.should.beUnchecked());
Then.Fact('gift wrapping can be ticked').shown(PreferencesPage.giftWrap, (box) => box.should.beEnabled());
Then.Fact('gift wrapping is read').shown(PreferencesPage.giftWrap, (box) => box.should.match({ label: 'Gift wrapping', checked: true }));

// @ts-expect-error — a button is never checked.
Then.Fact('saving is ticked').shown(PreferencesPage.save, (button) => button.should.beChecked());
// @ts-expect-error — nor is a textbox.
Then.Fact('the nickname is unticked').shown(PreferencesPage.nickname, (field) => field.should.beUnchecked());
// @ts-expect-error — a box is never invalid.
Then.Fact('gift wrapping is refused').shown(PreferencesPage.giftWrap, (box) => box.should.beInvalid());

// A radio group has a chosen radio and an enabled state.
const ProductPage = UI.page({
  route: '/products/:sku',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A product',
  elements: { rating: UI.components.radioGroup('Your rating'), delivery: UI.components.radioGroup(UI.by.role('group', 'Delivery')), category: UI.components.dropdown('Category'), wrap: UI.components.checkbox('Gift wrapping') },
});

Then.Fact('four stars are chosen').shown(ProductPage.rating, within('5s'), (group) => group.should.haveChosen('4'));
Then.Fact('express delivery is chosen').shown(ProductPage.delivery, (group) => group.should.haveChosen('Express'));
Then.Fact('the rating can be given').shown(ProductPage.rating, (group) => group.should.beEnabled());
Then.Fact('the rating is read').shown(ProductPage.rating, (group) => group.should.match({ label: 'Your rating' }));
Then.Fact('{stars:string} are chosen').shown(ProductPage.rating, (group, { stars }) => group.should.haveChosen(stars));

Then.Fact('the category is chosen').shown(ProductPage.category, (category) => category.should.haveChosen('Lamps'));
Then.Fact('the category can be changed').shown(ProductPage.category, (category) => category.should.beEnabled());
// @ts-expect-error — one choice is a text, not a list.
Then.Fact('the categories are chosen').shown(ProductPage.category, (category) => category.should.haveChosen(['Lamps']));
// @ts-expect-error — a dropdown reads what it chose, no value.
Then.Fact('the category is read').shown(ProductPage.category, (category) => category.should.match({ value: 'lamps' }));

const PizzaPage = UI.page({
  route: '/pizza',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A pizza',
  elements: { toppings: UI.components.dropdown('Toppings', { multiple: true }) },
});

Then.Fact('cheese and ham are chosen').shown(PizzaPage.toppings, (toppings) => toppings.should.haveChosen(['cheese', 'ham']));
Then.Fact('two toppings are chosen').shown(PizzaPage.toppings, (toppings) => toppings.chosen.should.haveCount(2));
// @ts-expect-error — several choices are a list.
Then.Fact('cheese is chosen').shown(PizzaPage.toppings, (toppings) => toppings.should.haveChosen('cheese'));
// @ts-expect-error — nor has a checkbox.
Then.Fact('gift wrapping is chosen').shown(ProductPage.wrap, (box) => box.should.haveChosen('yes'));
// @ts-expect-error — nor a button.
Then.Fact('checking out is chosen').shown(CartPage.checkOut, (button) => button.should.haveChosen('now'));
// @ts-expect-error — a radio group is never ticked.
Then.Fact('the rating is ticked').shown(ProductPage.rating, (group) => group.should.beChecked());
// @ts-expect-error — a choice is named: the group alone says nothing to choose.
Then.Fact('a rating is chosen').shown(ProductPage.rating, (group) => group.should.haveChosen());

// A link a refusal may find disabled is checked the same way in a should.
Then.Fact('help is not offered').shown(CartPage.help, (link) => link.should.beDisabled());
Then.Fact('help is offered').shown(CartPage.help, (link) => link.should.beEnabled());

// A list declaring no field reads the text of each row, and nothing else.
// @ts-expect-error the list reads { text }, so a mistyped key is refused.
Then.Fact('the cart holds a misspelled mug').shown(CartPage.lines, (rows) => rows.should.contain({ txet: 'Mug' }));

UI.by.role('button', 'Pay');
// @ts-expect-error no such role: the element would only be missing at run.
UI.by.role('buton', 'Pay');
