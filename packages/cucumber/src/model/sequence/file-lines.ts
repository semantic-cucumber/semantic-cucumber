import fs from 'node:fs';

const PIECE_BYTES = 1024 * 1024;
const LINE_END = 0x0a;

/** Read piece by piece: a file past the size of a string fails a whole read. */
export function* linesOfFile(file: string, pieceBytes = PIECE_BYTES): Generator<string> {
  const descriptor = fs.openSync(file, 'r');
  try {
    const piece = Buffer.alloc(pieceBytes);
    let pending = Buffer.alloc(0);
    for (let read = fs.readSync(descriptor, piece); read > 0; read = fs.readSync(descriptor, piece)) {
      // Cut on the byte of a line end before decoding, so a character on several bytes is never split.
      let unread = Buffer.concat([pending, piece.subarray(0, read)]);
      for (let end = unread.indexOf(LINE_END); end >= 0; end = unread.indexOf(LINE_END)) {
        yield unread.subarray(0, end).toString('utf8');
        unread = unread.subarray(end + 1);
      }
      pending = unread;
    }
    if (pending.length > 0) yield pending.toString('utf8');
  } finally {
    fs.closeSync(descriptor);
  }
}
