import {
  immediately,
  throughout,
  within,
  type BuiltBySemanticCucumber,
  type CompositeDelta,
  type CompositeMark,
  type Immediately,
  type JournalMark,
  type KeptByTheBrowser,
  type KeptNow,
  type NamedPartsDelta,
  type Observable,
  type ObservableForm,
  type ObservedAs,
  type RowsDelta,
  type SemanticFamily,
  type StoredTable,
  type System,
  type Throughout,
  type Within,
} from '../../src/index';

/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
interface Order {
  readonly orderId: string;
  readonly total: number;
}

const lamp: Order = { orderId: 'A-1', total: 3 };

declare const built: BuiltBySemanticCucumber;

// @ts-expect-error — an object written by hand is measured by nobody.
export const handWritten: Observable<number, number> = { name: 'counter', form: 'journal', mark: async () => 0, since: async () => 0 };

export const placedOrders: Observable<number, readonly Order[]> = { ...built, name: 'db:orders', form: 'state', mark: async () => 0, since: async () => [lamp] };
// @ts-expect-error — what is measured says what moved since a mark.
export const neverCompared: Observable<number, readonly Order[]> = { ...built, name: 'db:orders', form: 'state', mark: async () => 0 };

export const storedOrders: ObservedAs<'stored', number, readonly Order[]> = { ...placedOrders, semanticFamily: 'stored' };
// @ts-expect-error — a message is not what a table stores.
export const storedMessage: ObservedAs<'stored', number, readonly Order[]> = { ...placedOrders, semanticFamily: 'message' };

export const forms: readonly ObservableForm[] = ['journal', 'state'];
// @ts-expect-error — a system is a journal or a state.
export const unknownForm: ObservableForm = 'stream';

export const families: readonly SemanticFamily[] = ['stored', 'call', 'message', 'shown', 'state'];
// @ts-expect-error — no verb reads this family.
export const unknownFamily: SemanticFamily = 'mail';

export const ordersTable: StoredTable = { database: 'db:orders', instance: 'default', table: 'orders', sliced: false };
// @ts-expect-error — a stored table says whether the view reads only a slice of it.
export const unknownSlice: StoredTable = { database: 'db:orders', instance: 'default', table: 'orders' };

export const ordersSystem: System = { name: 'db:orders', reset: async () => undefined };
// @ts-expect-error — a system has a name.
export const namelessSystem: System = { reset: async () => undefined };

export const movedLeaves: CompositeDelta = { byLeaf: { 'shop:placeOrder': [lamp] } };
// @ts-expect-error — the parts of a composite are read by leaf.
export const flatDelta: CompositeDelta = { created: [lamp] };

declare const shopDelta: NamedPartsDelta<{ readonly placeOrder: Observable<number, readonly Order[]> }>;
export const placedThroughTheShop: readonly Order[] = shopDelta.placeOrder;
// @ts-expect-error — only a declared part reads by its name.
void shopDelta.cancelOrder;

export const marksByLeaf: CompositeMark = new Map([['shop:placeOrder', 1]]);
// @ts-expect-error — the marks of a composite are a map.
export const plainMarks: CompositeMark = { 'shop:placeOrder': 1 };

export const journalMark: JournalMark = { at: 3, bySource: { 'bus:orders': 3 } };
// @ts-expect-error — a mark counts the entries of the journal.
export const uncountedMark: JournalMark = { bySource: { 'bus:orders': 3 } };

export const movedRows: RowsDelta<Order> = { created: [lamp], updated: [{ before: lamp, after: { ...lamp, total: 4 } }], removed: [] };
// @ts-expect-error — an update gives the row before and the row after.
export const halfAnUpdate: RowsDelta<Order> = { created: [], updated: [{ after: lamp }], removed: [] };

declare const keptTotal: KeptNow<number>;
export const totalKept: number = keptTotal.value;
// @ts-expect-error — the value kept has the declared type.
export const totalKeptAsText: string = keptTotal.value;

declare const keptCart: KeptByTheBrowser<readonly Order[]>;
export const cartRead: Promise<readonly Order[]> = keptCart.read();
// @ts-expect-error — what the browser keeps is read under its declared type.
export const cartReadAsText: Promise<string> = keptCart.read();

export const retried: Within = within('5s');
// @ts-expect-error — the options of a step are no window.
export const stepOptions: Within = { timeout: 5_000 };

export const held: Throughout = throughout('3s');
// @ts-expect-error — a presence waited for is not an absence held.
export const waited: Throughout = within('3s');

export const readOnce: Immediately = immediately();
// @ts-expect-error — a window is not read once.
export const readOverAWindow: Immediately = throughout('3s');
