import { Injectable, signal } from '@angular/core';

/** Whether the browser has a network now: it says so when it loses it and when it gets it back. */
@Injectable({ providedIn: 'root' })
export class NetworkStatus {
  private readonly current = signal(navigator.onLine);
  readonly online = this.current.asReadonly();

  constructor() {
    addEventListener('online', () => this.current.set(true));
    addEventListener('offline', () => this.current.set(false));
  }
}
