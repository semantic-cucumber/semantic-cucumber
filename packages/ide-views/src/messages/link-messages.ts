// A page knows a command by its index alone: the host keeps the commands, and runs them.
export interface LinkMessage {
  readonly type: 'command';
  readonly index: number;
}
