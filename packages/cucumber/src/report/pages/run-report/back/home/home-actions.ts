import { usePageContext } from '../../../../shell/start/page-context';

/**
 * What the page lends the home through its bridge, to lead elsewhere. None in Node, where nothing is clicked.
 */
export interface HomeActions {
  readonly openIncomplete: (kind?: string) => void;
  readonly openHoles: () => void;
  readonly wayReport?: {
    readonly open: (key: string, way: string) => void;
    readonly openOnStack: (key: string, stack: string) => void;
  };
  readonly domainCoverage: boolean;
  readonly executed: boolean;
}

export function useHomeActions(): Partial<HomeActions> {
  return usePageContext().actions as Partial<HomeActions>;
}
