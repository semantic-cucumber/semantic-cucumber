import type { PushedMessage } from '../push-client';

/**
 * How the frames of a channel translate to messages and back: the convention of the server, the same for every
 * frame of the connection. `read` receives the frame parsed from JSON, or its text when it is not JSON, and
 * returns `undefined` for a frame that is no message the views know; a string `write` returns is sent as is.
 */
export interface FrameCodec {
  read(frame: unknown): PushedMessage | undefined;
  write(subject: string, body: unknown): unknown;
}

/** How the subject of a frame is read: a field of it (`type` by default), or a codec for any other convention. */
export type FrameConvention =
  | { readonly subjectField?: string; readonly codec?: never }
  | { readonly codec: FrameCodec; readonly subjectField?: never };

/** The convention most JSON channels follow: the subject in a field of the frame, the body the rest of it. */
export function subjectFieldCodec(field: string): FrameCodec {
  return {
    read: (frame) => {
      if (typeof frame !== 'object' || frame === null) return undefined;
      const { [field]: subject, ...body } = frame as Record<string, unknown>;
      return typeof subject === 'string' ? { subject, body } : undefined;
    },
    write: (subject, body) => {
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        throw new Error(`The body sent as "${subject}" must be an object, its fields sit beside "${field}" in the frame: give an object, or a codec.`);
      }
      return { [field]: subject, ...body };
    },
  };
}

/** A frame as JSON when it is, its text otherwise. */
export function parsedOrText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
