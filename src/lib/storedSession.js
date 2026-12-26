/**
 * The last sign-in on this device. Without a connection an expired sign-in can't be renewed, and getSession()
 * then reports nobody as signed in. The server still refuses an expired sign-in, so this only opens saved data.
 */
export function readStoredSession(projectUrl, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(`sb-${new URL(projectUrl).hostname.split(".")[0]}-auth-token`));
    return saved?.refresh_token && saved.user?.id ? saved : null;
  } catch {
    return null;
  }
}
