const RECOVERY_KEY = "hyper-tutor-password-recovery";

export function isRecoveryUrl(hash = "", search = "") {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  if (hashParams.get("error") || hashParams.get("error_code")) return false;
  return hashParams.get("type") === "recovery" || new URLSearchParams(search).get("type") === "recovery";
}

// sessionStorage keeps the user on the reset form if they refresh before saving.
export function markPasswordRecovery() {
  try {
    sessionStorage.setItem(RECOVERY_KEY, "true");
  } catch {
    // Storage can be blocked; the in-memory App state still covers this page view.
  }
}

export function clearPasswordRecovery() {
  try {
    sessionStorage.removeItem(RECOVERY_KEY);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}

export function isPasswordRecoveryPending() {
  try {
    return sessionStorage.getItem(RECOVERY_KEY) === "true";
  } catch {
    return false;
  }
}

export function validateNewPassword(password, confirmation) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password !== confirmation) return "Passwords do not match.";
  return "";
}
