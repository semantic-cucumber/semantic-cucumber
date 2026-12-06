import type { ExplorerState } from './explorer-state';

export type ExplorerTransition<Scenario> = (state: ExplorerState<Scenario>) => ExplorerState<Scenario>;

/** The explorer's state, held once: it changes only by its transitions, and every part that follows it is told. */
export interface ExplorerStore<Scenario> {
  readonly state: () => ExplorerState<Scenario>;
  readonly change: (transition: ExplorerTransition<Scenario>) => void;
  readonly subscribe: (listener: (state: ExplorerState<Scenario>) => void) => () => void;
}

export function createExplorerStore<Scenario>(initial: ExplorerState<Scenario>): ExplorerStore<Scenario> {
  let current = initial;
  const listeners = new Set<(state: ExplorerState<Scenario>) => void>();
  return {
    state: () => current,
    change: (transition) => {
      const next = transition(current);
      if (next === current) return;
      current = next;
      listeners.forEach((listener) => listener(next));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
