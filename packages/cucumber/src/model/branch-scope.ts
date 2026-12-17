import type { Branch } from './branches';

type ScopeSetting = Pick<Branch, 'access' | 'resourceScope'>;

/** The scope part of a key: an access and a resource placed in the same scope are two settings, never one. */
export function scopeKeyOf(setting: ScopeSetting): string {
  return `${setting.access.join(' · ')}|${setting.resourceScope.join(' · ')}`;
}

export function hasScope(setting: ScopeSetting): boolean {
  return setting.access.length > 0 || setting.resourceScope.length > 0;
}
