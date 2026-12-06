import { unscopedName } from '../../../model/facts/project/package-name';

/** A project as the rail lists it: its name, and the folder that tells it from another of the same path. */
interface NamedProject {
  readonly name: string;
  readonly path: string;
}

/**
 * The name the rail shows of each project, by its path: its package name without its npm scope (`@demo-shop/orders`
 * → `orders`), the scope repeated on every line of a group crowding out what tells them apart. Kept whole where two
 * different names would read the same once cut.
 */
export function shortNamesOf(projects: readonly NamedProject[]): Map<string, string> {
  const fullNamesOf = new Map<string, Set<string>>();
  for (const { name } of projects) {
    const short = unscopedName(name);
    fullNamesOf.set(short, (fullNamesOf.get(short) ?? new Set()).add(name));
  }
  return new Map(
    projects.map(({ name, path }) => {
      const short = unscopedName(name);
      return [path, fullNamesOf.get(short)!.size > 1 ? name : short];
    }),
  );
}

