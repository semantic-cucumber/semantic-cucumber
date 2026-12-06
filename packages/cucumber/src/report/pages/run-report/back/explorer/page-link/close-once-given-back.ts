/**
 * A dialog that borrowed the Box gives it back before it closes: a browser fires `close` in a later task, and a
 * giving back done there would undo where the button that closed the dialog leads.
 */
export function closeOnceGivenBack(giveBack: () => void, dialog: HTMLDialogElement | null | undefined): void {
  giveBack();
  dialog?.close();
}
