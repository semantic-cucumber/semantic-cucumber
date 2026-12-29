import { describe, expect, it } from 'vitest';
import { Actor } from '../../../src/runtime/actors/actor';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';
import { choosingWay, wayDependencies, WaySelection } from '../../../src/runtime/steps/ways';

type Handler = (parameter: { pickle?: { name?: string } }) => void;

class Member extends Actor {}

function hooks() {
  const before: Handler[] = [];
  const after: Handler[] = [];
  const dependencies = wayDependencies(
    (handler) => before.push(handler),
    (handler) => after.push(handler),
  );
  const run = async (name: string, body: () => Promise<unknown>): Promise<void> => {
    for (const handler of before) handler({ pickle: { name } });
    try {
      await body();
    } finally {
      for (const handler of after) handler({ pickle: { name } });
    }
  };
  return { dependencies, before, after, run };
}

/** `When.ActorPerforms`, registered and played as Cucumber does. */
function registered(dependencies = hooks().dependencies) {
  const harness = stepHarness({ actors: { customer: Member } });
  const When = withOperations(harness.define, { phrases: harness.phrases, ways: dependencies });
  return { ...harness, When };
}

describe('When.ActorPerforms(…).via', () => {
  it('plays the reference way outside any variant', async () => {
    const { dependencies, run } = hooks();
    const { When, play } = registered(dependencies);
    const played: string[] = [];

    When.ActorPerforms('the {customer} opens the board', 'the URL', () => played.push('url')).via('the tab', () => played.push('tab'));

    await run('Open the board', () => play('the customer opens the board'));
    expect(played).toEqual(['url']);
  });

  it('plays the way the current variant names', async () => {
    const { dependencies, run } = hooks();
    const { When, play } = registered(dependencies);
    const played: string[] = [];

    When.ActorPerforms('the {customer} opens the board', 'the URL', () => played.push('url'))
      .via('the tab', () => played.push('tab'))
      .via('the menu', () => played.push('menu'));

    await run('Open the board · via the menu', () => play('the customer opens the board'));
    expect(played).toEqual(['menu']);
  });

  it('gives the way exactly the object the reference receives', async () => {
    const { dependencies, run } = hooks();
    const { When, play } = registered(dependencies);
    const seen: unknown[] = [];

    When.ActorPerforms('the {customer} opens task {id:int}', 'the URL', () => undefined).via('the list', ({ customer, id }) =>
      seen.push(customer instanceof Member, id),
    );

    await run('Open · via the list', () => play('the customer opens task 2'));
    expect(seen).toEqual([true, 2]);
  });

  it('fails a variant whose way no step knows', async () => {
    const { dependencies, run } = hooks();
    const { When, play } = registered(dependencies);

    When.ActorPerforms('the {customer} opens the board', 'the URL', () => undefined).via('the tab', () => undefined);

    await expect(run('Open the board · via the menu', () => play('the customer opens the board'))).rejects.toThrow(/via the menu.*played no way/);
  });

  it('installs its hooks once, and only when a way is declared', () => {
    const { dependencies, before } = hooks();
    const { When } = registered(dependencies);

    When.ActorPerforms('the {customer} opens the board', () => undefined);
    expect(before).toHaveLength(0);

    When.ActorPerforms('the {customer} opens the list', 'the URL', () => undefined).via('a', () => undefined).via('b', () => undefined);
    When.ActorPerforms('the {customer} opens the menu', 'the URL', () => undefined).via('a', () => undefined);
    expect(before).toHaveLength(1);
  });

  describe('refuses', () => {
    const declare = (label: unknown, way: unknown = () => undefined) => {
      const { When } = registered();
      return () =>
        When.ActorPerforms('the {customer} opens the board', 'the URL', () => undefined)
          .via('the tab', () => undefined)
          .via(label as string, way as never);
    };

    it('an empty label', () => {
      expect(declare('  ')).toThrow(/non-empty literal label/);
    });

    it('a label that is not a string', () => {
      expect(declare(42)).toThrow(/non-empty literal label/);
    });

    it('two ways of the same name', () => {
      expect(declare('the tab')).toThrow(/two ways named "the tab"/);
    });

    it('a label imitating a variant name', () => {
      expect(declare('x · via y')).toThrow(/reserved for variant names/);
    });

    it('a way that is not a callback', () => {
      expect(declare('the menu', 'navigate')).toThrow(/must be a callback/);
    });

    it('a way named like the default way', () => {
      expect(declare('the URL')).toThrow(/two ways named "the URL"/);
    });

    it('a way written for positional arguments', () => {
      expect(declare('the menu', (_actor: unknown, _extra: unknown) => undefined)).toThrow(/declares 2 arguments, and receives 1/);
    });
  });

  it('strips the default way name before registering with Cucumber', () => {
    const { When, registered: received } = registered();

    When.ActorPerforms('the {customer} opens the board', 'the URL', () => undefined);

    expect(received[0]?.args).not.toContain('the URL');
    expect(received[0]?.args[0]).toBe('the {customer} opens the board');
  });

  it('requires naming the default way as soon as another is declared', () => {
    const { When } = registered();

    expect(() => When.ActorPerforms('the {customer} opens the board', () => undefined).via('the tab', () => undefined)).toThrow(
      /without naming its default way/,
    );
  });

  it('refuses an empty default way name', () => {
    const { When } = registered();

    expect(() => When.ActorPerforms('the {customer} opens the board', ' ', () => undefined)).toThrow(/non-empty literal label/);
  });

  it('refuses .via outside When', () => {
    const { ways } = choosingWay(() => undefined, { pattern: 'the {actor} opens the board', operation: 'ActorPerforms' }, undefined, 0, 'the URL');
    expect(() => ways.via('the tab', () => undefined)).toThrow(/only available on When.ActorPerforms/);
  });
});

describe('the ways of doing a suite declares', () => {
  // A run played outside semantic-cucumber run plays none of them: its end says so only if there are some.
  it('are known declared once a phrase declares one by .via, and not before', () => {
    const { dependencies } = hooks();
    const { When } = registered(dependencies);

    When.ActorPerforms('the {customer} opens the cart', () => undefined);
    expect(dependencies.declared()).toBe(false);

    When.ActorPerforms('the {customer} opens the board', 'the URL', () => undefined).via('the tab', () => undefined);
    expect(dependencies.declared()).toBe(true);
  });
});

describe('WaySelection', () => {
  it('forgets the way when leaving the scenario', () => {
    const selection = new WaySelection();
    selection.enter('Open · via the tab');
    selection.markPlayed();

    expect(selection.leave()).toBeUndefined();
    expect(selection.current()).toBeUndefined();
  });

  it('reports nothing for an ordinary scenario', () => {
    const selection = new WaySelection();
    selection.enter('Open');

    expect(selection.leave()).toBeUndefined();
  });
});


describe('When.ActorPerforms(phrase) alone', () => {
  // Its default way is single: it goes in the head; only its variants chain, by .via.
  it('is refused at definition, asking for the default way in the head', () => {
    const { When } = registered();
    const phraseAlone = When.ActorPerforms as unknown as (pattern: string) => unknown;

    expect(() => phraseAlone('the {customer} opens the board')).toThrow(/ActorPerforms\('the \{customer\} opens the board', …\) expects a callback/);
  });
});

describe('When.ActorInteractsWithUI(…).via', () => {
  it('plays the way the current variant names', async () => {
    const { dependencies, run } = hooks();
    const { When, play } = registered(dependencies);
    const played: string[] = [];

    When.ActorInteractsWithUI('the {customer} opens the board', 'the URL', () => played.push('url')).via('the tab', () => played.push('tab'));

    await run('Open the board · via the tab', () => play('the customer opens the board'));
    expect(played).toEqual(['tab']);
  });

  it('quotes the primitive the step is written with when its default way has no name', () => {
    const { When } = registered();

    expect(() => When.ActorInteractsWithUI('the {customer} opens the board', () => undefined).via('the tab', () => undefined)).toThrow(
      "Write When.ActorInteractsWithUI('the {customer} opens the board', '‹default way›', callback).via('the tab', …).",
    );
  });

  it('quotes the primitive when a way asks for the arguments one by one', () => {
    const { When } = registered();

    expect(() => When.ActorInteractsWithUI('the {customer} opens the board', 'the URL', () => undefined).via('the tab', ((first: unknown, second: unknown) => [first, second]) as never)).toThrow(
      /ActorInteractsWithUI way "the tab"/,
    );
  });
});

describe('a step with ways a refusal left unplayed', () => {
  it('does not fail its variant, which proves nothing but broke nothing', async () => {
    const { dependencies, run } = hooks();
    const chosen = choosingWay(() => undefined, { pattern: 'opens the board', operation: 'When.ActorPerforms' }, dependencies, 0, 'the URL');
    chosen.ways.via('the tab', () => undefined);

    await expect(run('Open · via the tab', async () => chosen.leftUnplayed())).resolves.toBeUndefined();
  });
});
