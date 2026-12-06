// "an internal service", "the internal service", "the visitor" or a first name: the article is not part of the name.
export const ACTOR = '(?:an |the )?(internal service|visitor|[A-Z][a-z]+)';

export const SKU = '([a-z]+(?:-[a-z]+)+)';

export const QUOTED = '"([^"]*)"';

export function phrase(pattern: string): RegExp {
  return new RegExp(`^${pattern}$`);
}
