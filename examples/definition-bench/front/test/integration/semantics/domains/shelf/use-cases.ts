import { UseCases } from '@semantic-cucumber/cucumber';
import type { Actionable } from '@semantic-cucumber/cucumber';

import { LateShelfPage } from '../../pages/late-shelf.page';
import { ShelfPage } from '../../pages/shelf.page';

/** A gesture on the shelf; withheld, the visitor opens the shelf and leaves the button alone. */
const onTheShelf = (description: string, target: Actionable) =>
  UseCases.create({
    description,
    ui: {
      access: 'public',
      exec: async (visitor, { withheld = false }: { withheld?: boolean }) => {
        await visitor.open(ShelfPage);
        if (!withheld) await visitor.click(target);
      },
    },
  });

export const showTheLamp = onTheShelf('Show the lamp', ShelfPage.show);
export const save = onTheShelf('Save', ShelfPage.save);
export const dismissTheWelcome = onTheShelf('Dismiss the welcome', ShelfPage.dismiss);
/**
 * Withheld, the visitor clicks a button that changes nothing: a use case that only opened its page would be its
 * arrival, and what the page shows as it loads would be its effect.
 */
export const greetAgain = UseCases.create({
  description: 'Greet again',
  ui: {
    access: 'public',
    exec: async (visitor, { withheld = false }: { withheld?: boolean }) => {
      await visitor.open(ShelfPage);
      await visitor.click(withheld ? ShelfPage.wait : ShelfPage.greet);
    },
  },
});
export const rememberTheLamp = onTheShelf('Remember the lamp', ShelfPage.remember);
export const finish = onTheShelf('Finish', ShelfPage.finish);

/** On the shelf rendered after a call; withheld, the visitor clicks a button that changes nothing. */
const onTheLateShelf = (description: string, target: Actionable) =>
  UseCases.create({
    description,
    ui: {
      access: 'public',
      exec: async (visitor, { withheld = false }: { withheld?: boolean }) => {
        await visitor.open(LateShelfPage);
        await visitor.click(withheld ? LateShelfPage.wait : target);
      },
    },
  });

export const dismissTheLateWelcome = onTheLateShelf('Dismiss the late welcome', LateShelfPage.dismiss);
export const greetAgainLate = onTheLateShelf('Greet again late', LateShelfPage.greet);
