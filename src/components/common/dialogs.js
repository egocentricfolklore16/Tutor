/** App-wide replacements for the browser's alert() and confirm(). <DialogHost /> in App.jsx draws them. */
let host = null;

export function setDialogHost(next) {
  host = next;
}

/** Shows a short message at the bottom of the screen. */
export function notify(message, tone = "success") {
  host?.notify(message, tone);
}

/** Resolves to true when the person confirms, and false when they cancel or close the dialog. */
export function confirmAction({ title, message, confirmLabel = "Delete", danger = true }) {
  return host ? host.confirm({ title, message, confirmLabel, danger }) : Promise.resolve(false);
}
