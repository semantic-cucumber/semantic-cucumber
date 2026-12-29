import { BUILT_BY_SEMANTIC_CUCUMBER } from '@semantic-cucumber/system/internal';

/** To spread into a fake whose annotation types its members. */
export const BUILT = { [BUILT_BY_SEMANTIC_CUCUMBER]: true as const };

/** Stands for what a library view builds, in a test that needs no real system behind it. */
export const builtByLibrary = <T extends object>(fake: T): Built<T> =>
  Object.assign(fake, { [BUILT_BY_SEMANTIC_CUCUMBER]: true as const }) as Built<T>;

/** Distributed, so that the annotation of a variable never decides what `T` is: a fake is typed by what it is. */
type Built<T> = T extends unknown ? T & { readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true } : never;
