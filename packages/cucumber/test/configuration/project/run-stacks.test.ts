import { describe, expect, it } from 'vitest';
import { allOf, playsAllStacks, resolveStack, runFilterOf, stackMatrixOf, stackNamesOf, stackNarrowsTheSuite } from '../../../src/configuration/project/run-stacks';

const STACKS = {
  mysql: { vars: { COMPOSE_PROFILES: ['mysql'], DATABASE_URL: 'mysql://root:root@localhost:3307/shop' } },
  postgres: { vars: { COMPOSE_PROFILES: ['postgres'], DATABASE_URL: 'postgres://shop:shop@localhost:5433/shop' } },
  mongo: { vars: { COMPOSE_PROFILES: ['mongo'], MONGO_URL: 'mongodb://localhost:27018/shop' } },
  rabbit: { vars: { COMPOSE_PROFILES: ['rabbit', 'mongo'], BROKER_URL: 'amqp://localhost:5673' } },
};

describe('choosing the stacks of a run', () => {
  it('changes nothing when the project declares no stack', () => {
    expect(resolveStack({}, undefined)).toBeUndefined();
  });

  it('plays the default stack when the command line names none', () => {
    expect(resolveStack({ stacks: STACKS, defaultStack: 'mysql' }, undefined)).toEqual({
      names: ['mysql'],
      label: 'mysql',
      vars: { COMPOSE_PROFILES: 'mysql', DATABASE_URL: 'mysql://root:root@localhost:3307/shop' },
    });
  });

  it.each(['constructor', 'toString'])('refuses the undeclared stack %s, a name every object carries', (name) => {
    expect(() => resolveStack({ stacks: STACKS }, [name])).toThrow(`Unknown stack "${name}"`);
  });

  it('plays the stacks the command line names, over the default', () => {
    expect(resolveStack({ stacks: STACKS, defaultStack: 'mysql' }, ['postgres'])?.vars['DATABASE_URL']).toBe(
      'postgres://shop:shop@localhost:5433/shop',
    );
  });

  it('combines stacks: a list adds up without repeating itself, the values of each stack join', () => {
    expect(resolveStack({ stacks: STACKS }, ['postgres', 'mongo', 'rabbit'])).toEqual({
      names: ['postgres', 'mongo', 'rabbit'],
      label: 'postgres + mongo + rabbit',
      vars: {
        COMPOSE_PROFILES: 'postgres,mongo,rabbit',
        DATABASE_URL: 'postgres://shop:shop@localhost:5433/shop',
        MONGO_URL: 'mongodb://localhost:27018/shop',
        BROKER_URL: 'amqp://localhost:5673',
      },
    });
  });

  it('takes a default made of several stacks', () => {
    expect(resolveStack({ stacks: STACKS, defaultStack: ['mysql', 'mongo'] }, undefined)?.label).toBe('mysql + mongo');
  });

  it('refuses two stacks that set the same single value: two engines on one axis', () => {
    expect(() => resolveStack({ stacks: STACKS }, ['mysql', 'postgres'])).toThrow(
      'DATABASE_URL is set by both stacks "mysql" and "postgres": they cannot be played together.',
    );
  });

  it('refuses a variable that is a list in one stack and a value in another', () => {
    const stacks = { a: { vars: { X: ['1'] } }, b: { vars: { X: '2' } } };
    expect(() => resolveStack({ stacks }, ['a', 'b'])).toThrow('X is set by both stacks "a" and "b"');
  });

  it('refuses an unknown stack, listing the declared ones', () => {
    expect(() => resolveStack({ stacks: STACKS }, ['oracle'])).toThrow(
      'Unknown stack "oracle". Declared: mysql, postgres, mongo, rabbit.',
    );
  });

  it('asks for a stack when stacks are declared and none is chosen', () => {
    expect(() => resolveStack({ stacks: STACKS }, undefined)).toThrow('Choose a stack: --stack <mysql|postgres|mongo|rabbit>');
  });

  it('refuses --stack when the project declares no stack', () => {
    expect(() => resolveStack({}, ['postgres'])).toThrow('--stack postgres is given, but semantic-cucumber.json declares no "stacks".');
  });

  it('plays a stack named twice once', () => {
    expect(resolveStack({ stacks: STACKS }, ['mysql', 'mysql'])?.names).toEqual(['mysql']);
  });
});

describe('reading --stack', () => {
  it('splits the stacks on commas, ignoring spaces and empty names', () => {
    expect(stackNamesOf('postgres, mongo,,rabbit')).toEqual(['postgres', 'mongo', 'rabbit']);
  });

  it('reads no stack from an absent or empty option', () => {
    expect(stackNamesOf(undefined)).toBeUndefined();
    expect(stackNamesOf(' , ')).toBeUndefined();
  });
});

describe('the scenarios a stack plays', () => {
  const MIGRATING = {
    kafka: { vars: { BROKER_URL: 'kafka://localhost:9095' } },
    rabbit: { vars: { BROKER_URL: 'amqp://localhost:5673' }, tags: '@migrated' },
    postgres: { vars: { DATABASE_URL: 'postgres://localhost:5433/shop' }, tags: 'not @mysql-only' },
  };

  it('filters nothing for a stack without tags: the reference plays everything', () => {
    expect(resolveStack({ stacks: MIGRATING }, ['kafka'])?.tags).toBeUndefined();
  });

  it('plays only the scenarios its expression selects, whatever the corpus names its tag', () => {
    expect(resolveStack({ stacks: MIGRATING }, ['rabbit'])?.tags).toBe('@migrated');
  });

  it('plays, for combined stacks, the scenarios every one of them selects', () => {
    expect(resolveStack({ stacks: MIGRATING }, ['postgres', 'rabbit'])?.tags).toBe('(not @mysql-only) and (@migrated)');
  });

  it('keeps the filter of the one filtered stack when combined with a stack that plays everything', () => {
    expect(resolveStack({ stacks: MIGRATING }, ['postgres', 'kafka'])?.tags).toBe('not @mysql-only');
  });
});

describe('combining tag expressions', () => {
  it('narrows a stack with a --tags given by hand: both must hold', () => {
    expect(allOf(['@migrated', '@orders'])).toBe('(@migrated) and (@orders)');
  });

  it('keeps an expression alone as it is, and nothing as nothing', () => {
    expect(allOf(['@migrated', undefined, '  '])).toBe('@migrated');
    expect(allOf([undefined, ''])).toBeUndefined();
  });

  it('does not repeat an expression given twice', () => {
    expect(allOf(['@migrated', '@migrated'])).toBe('@migrated');
  });

  it('keeps the precedence of each expression: an "or" stays inside its own parentheses', () => {
    expect(allOf(['@a or @b', 'not @c'])).toBe('(@a or @b) and (not @c)');
  });
});

describe('reading back the filter of a run', () => {
  it('gives the expression and the number of declared scenarios', () => {
    expect(runFilterOf('@migrated', '5')).toEqual({ tags: '@migrated', declared: 5 });
  });

  it('gives nothing for an unfiltered run, or a count it cannot read', () => {
    expect(runFilterOf(undefined, '5')).toBeUndefined();
    expect(runFilterOf('', '5')).toBeUndefined();
    expect(runFilterOf('@migrated', undefined)).toBeUndefined();
    expect(runFilterOf('@migrated', 'many')).toBeUndefined();
  });
});

describe('the matrix --stack all plays', () => {
  it('plays each declared stack alone when no matrix is declared', () => {
    expect(stackMatrixOf({ stacks: STACKS }).map((stack) => stack.label)).toEqual(['mysql', 'postgres', 'mongo', 'rabbit']);
  });

  it('plays the declared combinations: a service needs a database and a bus', () => {
    const matrix = stackMatrixOf({ stacks: STACKS, matrix: [['mysql'], ['postgres', 'rabbit']] });
    expect(matrix.map((stack) => stack.label)).toEqual(['mysql', 'postgres + rabbit']);
    expect(matrix[1]?.vars['COMPOSE_PROFILES']).toBe('postgres,rabbit,mongo');
  });

  it('refuses a matrix entry that cannot be played, before the first run raises an environment', () => {
    expect(() => stackMatrixOf({ stacks: STACKS, matrix: ['mysql', ['mysql', 'postgres']] })).toThrow(/DATABASE_URL is set by both/);
    expect(() => stackMatrixOf({ stacks: STACKS, matrix: ['oracle'] })).toThrow(/Unknown stack "oracle"/);
  });

  it('refuses --stack all without stacks, and a stack named "all"', () => {
    expect(() => stackMatrixOf({})).toThrow(/declares no "stacks"/);
    expect(() => stackMatrixOf({ stacks: { all: { vars: {} } } })).toThrow(/cannot be named "all"/);
  });

  it('reads --stack all as every stack, and nothing else as such', () => {
    expect(playsAllStacks(['all'])).toBe(true);
    expect(playsAllStacks(['all', 'mysql'])).toBe(false);
    expect(playsAllStacks(undefined)).toBe(false);
  });
});

describe('a stack that plays part of the suite', () => {
  const migrating = { stacks: { mysql: STACKS.mysql, rabbit: { ...STACKS.rabbit, tags: '@migrated' } }, defaultStack: 'mysql' };

  it('is one asked whose tags the default stack does not have', () => {
    expect(stackNarrowsTheSuite(migrating, ['rabbit'], false)).toBe(true);
  });

  it('is not the default stack, asked or not, even with tags of its own: the project plays it every day', () => {
    const taggedByDefault = { ...migrating, defaultStack: 'rabbit' };

    expect(stackNarrowsTheSuite(migrating, undefined, false)).toBe(false);
    expect(stackNarrowsTheSuite(migrating, ['mysql'], false)).toBe(false);
    expect(stackNarrowsTheSuite(taggedByDefault, ['rabbit'], false)).toBe(false);
  });

  it('is not a stack without tags, all the stacks, nor a stack played without its tags', () => {
    expect(stackNarrowsTheSuite({ stacks: STACKS, defaultStack: 'mysql' }, ['postgres'], false)).toBe(false);
    expect(stackNarrowsTheSuite(migrating, ['all'], false)).toBe(false);
    expect(stackNarrowsTheSuite(migrating, ['rabbit'], true)).toBe(false);
  });

  it('is one with tags when the project names no default stack', () => {
    expect(stackNarrowsTheSuite({ stacks: migrating.stacks }, ['rabbit'], false)).toBe(true);
  });
});
