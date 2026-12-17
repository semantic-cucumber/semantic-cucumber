type EntryIdentity = (entry: unknown) => string;

const identities = new WeakMap<object, EntryIdentity>();

export function withEntryIdentity<O extends object>(observable: O, identity: EntryIdentity): O {
  identities.set(observable, identity);
  return observable;
}

export function entryIdentityOf(observable: object): EntryIdentity | undefined {
  return identities.get(observable);
}
