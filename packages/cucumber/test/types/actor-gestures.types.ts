import { UI, type ChoiceHandle, type DialogHandle, type DisclosureHandle, type UIActor } from '../../src';
import { HumanActor, type Actor } from '../../src/runtime/actors/actor';
import { FrontHumanActor } from '../../src/runtime/actors/front-actors';
import type { MakesGestures, PlaysUseCases, ReadsResults } from '../../src/runtime/actors/actor-acts';
import type { ScreenGesture } from '../../src/vocabulary/steps/screen-gestures';
import type { Same } from './same';

// A gesture takes the page element it can act on: the wrong one is refused by the editor, not mid-scenario.
declare const actor: UIActor;

const OrderPage = UI.page({
  route: '/order',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The order',
  elements: {
    cancel: UI.components.dialog('Cancel the order', { confirm: 'Yes', dismiss: 'No' }),
    carrier: UI.components.dropdown('Carrier'),
    extras: UI.components.dropdown('Extras', { multiple: true }),
    sections: UI.components.tabs(UI.by.css('nav')),
    actions: UI.components.menu('Actions'),
    rating: UI.components.radioGroup('Rating'),
    history: UI.components.disclosure('History'),
    pay: UI.components.button('Pay'),
    raw: UI.by.css('.raw'),
  },
});

void actor.confirm(OrderPage.cancel);
void actor.dismiss(OrderPage.cancel);
void actor.choose(OrderPage.carrier, 'Post');
void actor.choose(OrderPage.extras, ['Gift wrap', 'Insurance']);
// @ts-expect-error — a dropdown that allows several choices is given a list.
void actor.choose(OrderPage.extras, 'Insurance');
// @ts-expect-error — a dropdown that allows one choice is given a text.
void actor.choose(OrderPage.carrier, ['Post']);
// @ts-expect-error — only a dropdown is given a list.
void actor.choose(OrderPage.rating, ['4']);
void actor.choose(OrderPage.sections, 'Lines');
void actor.choose(UI.by.label('Carrier'), 'Post');
void actor.choose(OrderPage.raw, ['Gift wrap']);
void actor.choose(OrderPage.actions, 'Duplicate');
void actor.choose(OrderPage.rating, '4');
void actor.expand(OrderPage.history);
void actor.collapse(OrderPage.history);

// @ts-expect-error — a bare locator is no dialog.
void actor.confirm(OrderPage.raw);
// @ts-expect-error — a locator written in place is no dialog.
void actor.confirm(UI.by.css('.ok'));
// @ts-expect-error — a button is no dialog.
void actor.dismiss(OrderPage.pay);
// @ts-expect-error — a button is not expanded.
void actor.expand(OrderPage.pay);
// @ts-expect-error — a dialog is not collapsed.
void actor.collapse(OrderPage.cancel);
// @ts-expect-error — nothing is chosen in a dialog.
void actor.choose(OrderPage.cancel, 'Yes');
// @ts-expect-error — a component outside any page has no handle to act on.
void actor.expand(UI.components.disclosure('History'));

// A helper of a project annotates the element it receives.
export const answerAndOpen = async (dialog: DialogHandle, list: ChoiceHandle, details: DisclosureHandle): Promise<void> => {
  await actor.confirm(dialog);
  await actor.choose(list, 'Post');
  await actor.expand(details);
};
void answerAndOpen(OrderPage.cancel, OrderPage.carrier, OrderPage.history);

// A gesture added to the front is given to its steps, and the actor of a back has none.
export const everyGestureIsGiven: Same<keyof MakesGestures, ScreenGesture> = true;
export const noGestureOnTheBase: Same<keyof Actor & ScreenGesture, never> = true;
export const noneIsPublicOnTheFront: Same<keyof FrontHumanActor, keyof Actor> = true;

class Shopper extends FrontHumanActor {
  readonly loyaltyPoints: number = 0;
  override async authenticate(): Promise<void> {
    await this.click(OrderPage.pay);
  }
}
class Clerk extends HumanActor {
  greet(): void {
    // @ts-expect-error — an actor of a back has no gesture, in its class either.
    void this.click;
  }
}
declare const shopper: Shopper;
declare const gesturing: UIActor<Shopper>;
declare const gesturingClerk: UIActor<Clerk>;
void gesturing.click(OrderPage.pay);
export const withItsOwnMembers: number = gesturing.loyaltyPoints;
export const anyUIActorWillDo: UIActor = gesturing;
export const stillOfItsClass: Shopper = gesturing;
// @ts-expect-error — outside a step of gestures, the actor makes none.
void shopper.click;
// @ts-expect-error — UIActor gives an actor of a back no gesture.
void gesturingClerk.click;

// The steps publish what the class keeps for the library: one signature each, written in two places.
export const performsAsTheStepSays: Same<Actor['performs'], PlaysUseCases['performs']> = true;
export const resultAsTheStepSays: Same<Actor['resultOf'], ReadsResults['resultOf']> = true;
