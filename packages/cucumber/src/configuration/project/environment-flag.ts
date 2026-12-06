/** Whether a variable that switches something is set: any value but empty, `0` or `false`, as `CI` and `NO_COLOR` read. */
export function isFlagSet(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized !== undefined && normalized !== '' && normalized !== 'false' && normalized !== '0';
}
