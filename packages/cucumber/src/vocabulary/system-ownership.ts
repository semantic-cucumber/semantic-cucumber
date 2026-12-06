/** `customers:public/profiles:readProfile` and `db:x.table` belong to `customers:public/profiles` and `db:x`, never `db:x_y`. */
export function owns(system: string, key: string): boolean {
  return key === system || (key.startsWith(system) && /^[.:/ ]/.test(key.slice(system.length)));
}
