export interface RouteChoice {
  /** `POST /v1/orders/:id`. */
  readonly route: string;
  /** The use case that already declares it. */
  readonly declaredBy?: string;
}

export interface RouteMethod {
  readonly method: string;
  readonly choice: RouteChoice;
}

export interface RouteNode {
  /** One segment, or several when nothing branches between them: `stores/:storeId`. */
  readonly label: string;
  readonly children: readonly RouteNode[];
  readonly methods: readonly RouteMethod[];
  /** The routes under it that no use case declares. */
  readonly undeclared: number;
}

const METHOD_ORDER = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/** The leading segments every route shares, `/v1`: they tell no route apart. */
export function sharedPrefix(routes: readonly RouteChoice[]): readonly string[] {
  const [first, ...others] = routes.map((choice) => segmentsOf(choice.route));
  if (first === undefined) return [];
  let length = first.length;
  for (const segments of others) {
    let common = 0;
    while (common < length && segments[common] !== undefined && segments[common] === first[common]) common += 1;
    length = common;
  }
  return first.slice(0, length);
}

/** The routes as a tree of their segments after the prefix, each path ending on its methods. */
export function routeTree(routes: readonly RouteChoice[], prefix: readonly string[]): RouteNode {
  const root: GrowingNode = { label: '', children: new Map(), methods: [] };
  for (const choice of routes) {
    let node = root;
    for (const segment of segmentsOf(choice.route).slice(prefix.length)) {
      const child = node.children.get(segment) ?? { label: segment, children: new Map(), methods: [] };
      node.children.set(segment, child);
      node = child;
    }
    node.methods.push({ method: methodOf(choice.route), choice });
  }
  const grown = settled(root);
  return { ...grown, children: grown.children.map(merged) };
}

interface GrowingNode {
  readonly label: string;
  readonly children: Map<string, GrowingNode>;
  readonly methods: RouteMethod[];
}

function settled(node: GrowingNode): RouteNode {
  const children = [...node.children.values()].map(settled).sort((left, right) => left.label.localeCompare(right.label));
  const methods = [...node.methods].sort((left, right) => METHOD_ORDER.indexOf(left.method) - METHOD_ORDER.indexOf(right.method));
  const undeclared = methods.filter((method) => method.choice.declaredBy === undefined).length + children.reduce((sum, child) => sum + child.undeclared, 0);
  return { label: node.label, children, methods, undeclared };
}

/** A segment nothing branches from is shown with the next one: one column less to cross. */
function merged(node: RouteNode): RouteNode {
  const children = node.children.map(merged);
  const [only] = children;
  if (node.methods.length === 0 && children.length === 1 && only !== undefined) return { ...only, label: `${node.label}/${only.label}` };
  return { ...node, children };
}

function segmentsOf(route: string): string[] {
  return (route.split(' ')[1] ?? '').split('/').filter((segment) => segment !== '');
}

function methodOf(route: string): string {
  return route.split(' ')[0] ?? '';
}
