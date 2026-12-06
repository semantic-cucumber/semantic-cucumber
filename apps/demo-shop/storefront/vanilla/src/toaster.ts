import { signal } from './core';

export type ToastStatus = 'success' | 'error' | 'info';

export interface Toast {
  readonly id: number;
  readonly status: ToastStatus;
  readonly text: string;
}

const DISMISS_MS = 3000;
let nextId = 1;

/** A toast is two facts for the tests: it appeared (a journal), and it is shown until it dismisses itself (a state). */
export const toaster = {
  toasts: signal<readonly Toast[]>([]),

  success(text: string): void {
    this.push('success', text);
  },

  info(text: string): void {
    this.push('info', text);
  },

  error(text: string): void {
    this.push('error', text);
  },

  push(status: ToastStatus, text: string): void {
    const id = nextId++;
    this.toasts.update((current) => [...current, { id, status, text }]);
    setTimeout(() => this.toasts.update((current) => current.filter((toast) => toast.id !== id)), DISMISS_MS);
  },
};
