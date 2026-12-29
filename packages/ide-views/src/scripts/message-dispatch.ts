export type MessageHandlers<Message extends { readonly type: string }> = {
  readonly [Type in Message['type']]: (message: Extract<Message, { readonly type: Type }>) => void;
};

// A page lets pass a message of a kind it does not follow, as a newer IDE may send one.
export function dispatchTo<Message extends { readonly type: string }>(handlers: MessageHandlers<Message>): (message: Message) => void {
  return (message) => (handlers[message.type as Message['type']] as ((message: Message) => void) | undefined)?.(message);
}
