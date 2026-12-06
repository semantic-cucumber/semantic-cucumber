import { Injectable, signal } from '@angular/core';

export type ToastStatus = 'success' | 'error' | 'info';

export interface Toast {
  readonly id: number;
  readonly status: ToastStatus;
  readonly text: string;
}

const DISMISS_MS = 3000;

/** A toast is two facts for the tests: it appeared (a journal), and it is shown until it dismisses itself (a state). */
@Injectable({ providedIn: 'root' })
export class Toaster {
  private nextId = 1;
  private readonly items = signal<readonly Toast[]>([]);

  readonly toasts = this.items.asReadonly();

  success(text: string): void {
    this.push('success', text);
  }

  info(text: string): void {
    this.push('info', text);
  }

  error(text: string): void {
    this.push('error', text);
  }

  private push(status: ToastStatus, text: string): void {
    const id = this.nextId++;
    this.items.update((current) => [...current, { id, status, text }]);
    setTimeout(() => this.items.update((current) => current.filter((toast) => toast.id !== id)), DISMISS_MS);
  }
}
