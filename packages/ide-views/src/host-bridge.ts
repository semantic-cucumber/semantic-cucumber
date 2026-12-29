export interface HostBridge<Received = unknown, Sent = unknown, State = unknown> {
  post(message: Sent): void;
  onMessage(listener: (message: Received) => void): void;
  restore(): State | undefined;
  remember(state: State): void;
}

declare global {
  interface Window {
    ideBridge?: HostBridge;
  }
}

// The IDE installs its bridge in a script of its own, run before the page's: a page never names the IDE that shows it.
export function hostBridge<Received, Sent, State = never>(): HostBridge<Received, Sent, State> {
  if (window.ideBridge === undefined) throw new Error('The IDE installed no bridge: the page needs the bridgeScript of its host');
  return window.ideBridge as HostBridge<Received, Sent, State>;
}
