/** What a suite loads of `semantics/`: everything but the test files, which an engine keeps beside it for Vitest. */
export const SEMANTICS_GLOB = 'semantics/**/!(*.test).ts';

/** The pattern that loads them too: Cucumber would run them outside Vitest. */
export const SEMANTICS_GLOB_WITH_TESTS = 'semantics/**/*.ts';
