import { SaidOfAReading } from '../observed-values/said-of-a-reading';

export type EntriesRead = readonly unknown[] | 'all';

/** The entries of its reading the checks of a step stood on, for the observation to tell the others unverified. */
export const entriesRead = new SaidOfAReading<EntriesRead>();
