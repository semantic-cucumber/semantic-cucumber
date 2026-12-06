/** Puts a text on the clipboard; where the clipboard is refused, through a hidden text area, as browsers allow. */
export function copyText(text: string, done: () => void): void {
  if (navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(text).then(done, () => {
      copyThroughTextArea(text);
      done();
    });
  else {
    copyThroughTextArea(text);
    done();
  }
}

function copyThroughTextArea(text: string): void {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand('copy');
  } catch {
    // A browser without the command copies nothing: the button still says what it did.
  }
  document.body.removeChild(area);
}
