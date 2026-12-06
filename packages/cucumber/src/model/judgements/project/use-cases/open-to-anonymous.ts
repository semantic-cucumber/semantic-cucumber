import type { AccessSignal } from '../model';

export function useCasesOpenToAnonymousOf(actions: readonly { readonly name: string; readonly accessSignal?: AccessSignal }[]): readonly string[] {
  return actions.filter((action) => action.accessSignal === 'openWithoutToken').map((action) => action.name);
}
