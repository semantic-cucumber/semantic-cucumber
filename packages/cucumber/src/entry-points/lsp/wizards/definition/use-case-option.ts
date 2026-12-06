import type { ActionDeclaration } from '../../../../analysis/declarations/actions';
import type { WizardOption } from '../../protocol';

export function routesDetail(routes: readonly { readonly method: string; readonly path: string }[]): { detail?: string } {
  return routes.length === 0 ? {} : { detail: routes.map((route) => `${route.method} ${route.path}`).join(' · ') };
}

/** A use case offered in a question: its name, what it does, and the routes it is reached by. */
export function useCaseOption(action: ActionDeclaration): WizardOption {
  return { id: action.name, label: action.name, description: action.description, ...routesDetail(action.routes), tags: [] };
}
