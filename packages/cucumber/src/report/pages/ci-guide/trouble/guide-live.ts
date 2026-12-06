import { createContext } from 'preact';
import type { GuideStepView } from '../ci-guide-view';

/** What the reader has done on the guide's steps, and how a step's gestures reach the page. None where nothing follows them. */
export interface GuideLive {
  readonly done: (step: GuideStepView) => boolean;
  readonly ticked: (id: string) => boolean;
  readonly flagged: ReadonlySet<string>;
  readonly arrived: boolean;
  readonly writing: string | null;
  readonly tick: (id: string, on: boolean) => void;
  readonly write: (root: string) => void;
}

export const GuideLiveContext = createContext<GuideLive | null>(null);

/** What the diagnosis of a failed job says: an error, that it knows nothing of the log, or its causes. */
export type Diagnosis =
  | { readonly kind: 'refused'; readonly said: string }
  | { readonly kind: 'unknown'; readonly said: string }
  | { readonly kind: 'causes'; readonly causes: readonly { readonly said: string; readonly step?: string; readonly number?: number }[] };

/** The failing job the reader chose, what the guide diagnosed, and how the trouble's gestures reach the page. */
export interface TroubleLive {
  readonly chosen: number | null;
  readonly way: 'trigger' | 'other' | null;
  readonly diagnosis: Diagnosis | null;
  /** The message, or `log` for the pasted one, being diagnosed. */
  readonly busy: string | null;
  readonly choose: (at: number, way: 'trigger' | 'other') => void;
  readonly diagnose: (log: string, busy: string) => void;
}

export const TroubleLiveContext = createContext<TroubleLive | null>(null);
