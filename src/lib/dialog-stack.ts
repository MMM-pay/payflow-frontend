/**
 * Which open dialog holds the keyboard. A dialog can open on top of another
 * one, as the signing review does over a confirmation; only the topmost may
 * trap focus and answer Escape. Two traps at once pull focus back and forth
 * without end.
 */
const open: HTMLElement[] = [];

/** Put a dialog on top. Returns the function that takes it off again. */
export function pushDialog(root: HTMLElement): () => void {
  open.push(root);
  return () => {
    const at = open.lastIndexOf(root);
    if (at !== -1) open.splice(at, 1);
  };
}

/** Whether nothing has opened above this dialog. */
export function isTopDialog(root: HTMLElement): boolean {
  return open[open.length - 1] === root;
}
