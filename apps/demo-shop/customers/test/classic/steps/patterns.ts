// "a visitor", "the internal service" or a first name: the article is not part of the name.
export const ACTOR = '(?:an |a |the )?(internal service|visitor|[A-Z][a-z]+)';

export const QUOTED = '"([^"]*)"';

export function phrase(pattern: string): RegExp {
  return new RegExp(`^${pattern}$`);
}
