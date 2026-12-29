import { RefusedInput } from './refused-input';

/** A file another version of the library wrote in a format this one does not read. */
export class OtherFormat extends RefusedInput {
  constructor(
    readonly file: string,
    readonly format: number,
    readonly known: number,
  ) {
    super(`${file} was written by ${format > known ? 'a more recent' : 'an earlier'} version of semantic-cucumber (format ${format}, this one reads format ${known}).`);
  }
}
