import { Actors } from '@semantic-cucumber/cucumber';

/** Declared as `generate actor --kind Human` writes it, with no credentials and no sign-in: every act is measured anonymous. */
export class Newcomer extends Actors.Human {}
