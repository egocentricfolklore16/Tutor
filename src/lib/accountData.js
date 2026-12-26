import supabase from "./supabase.js";
import { FILE_BUCKETS, listFiles } from "../../supabase/functions/_shared/account-data.js";
import { mapAuthError } from "./authErrors.js";
import { hasConnection, isConnectionError } from "./connection.js";
import { deleteRecords } from "./deviceStore.js";
import { clearCopies } from "./offline.js";
import { syncNotes } from "./offlineNotes.js";
import { syncReviews } from "./offlineReviews.js";
import { releasePushSubscription } from "./push.js";
import { makeZip } from "./zip.js";

const FAILED = "Something went wrong. Please try again.";

const requireConnection = () => {
  if (!hasConnection()) throw new Error("You need an internet connection for this.");
};

/** Asks the account-data function. Throws an error with a message for the student, and a `code` when there is one. */
async function ask(body) {
  const { data, error } = await supabase.functions.invoke("account-data", { body });
  if (!error) return data;
  if (error.name === "FunctionsFetchError") {
    throw Object.assign(new Error("There was no answer. Please check your connection and try again."), { noAnswer: true });
  }
  const answer = await error.context?.json?.().catch(() => null);
  throw Object.assign(new Error(answer?.error || FAILED), { code: answer?.code });
}

const README = (missing) => `Your Hyper Tutor data

my-data.json    Everything we store about you, grouped by table. Any text editor or browser can open it.
files           The files and pictures you uploaded.

Not included:
- Messages and answers that other people wrote. They belong to them.
- Reports that other people made, to protect whoever reported.
- The secret keys your devices use to receive notifications.
- Work that is still waiting on another device to be sent.
${missing.length ? `\nThese files could not be downloaded:\n${missing.map((path) => `- ${path}`).join("\n")}\n` : ""}`;

/** Makes a ZIP of everything stored about the student. Returns it with the files that could not be included. */
export async function exportMyData(userId) {
  requireConnection();
  // Notes and reviews made without a connection belong in the copy too.
  await Promise.allSettled([syncNotes(userId), syncReviews(userId)]);
  const copy = await ask({ action: "export" });

  const files = [];
  const missing = [];
  for (const bucket of FILE_BUCKETS) {
    for (const path of await listFiles(supabase.storage, bucket, userId)) {
      const { data, error } = await supabase.storage.from(bucket).download(path);
      const name = `files/${bucket}/${path.slice(userId.length + 1)}`;
      if (error) missing.push(name);
      else files.push({ name, content: new Uint8Array(await data.arrayBuffer()) });
    }
  }
  const zip = makeZip([
    { name: "READ ME.txt", content: README(missing) },
    { name: "my-data.json", content: JSON.stringify({ exported_at: new Date().toISOString(), ...copy }, null, 2) },
    ...files,
  ]);
  return { zip, missing };
}

export function saveFile(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** A fresh sign-in, which deleting the account asks for. */
export async function confirmPassword(email, password) {
  requireConnection();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.code === "invalid_credentials" ? "That password isn't right." : mapAuthError(error).message);
}

export async function confirmWithGoogle() {
  requireConnection();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  if (error) throw new Error(mapAuthError(error).message);
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Whether deleting `userId` should clear this localStorage key. Another student's work on the same device stays. */
export function belongsToAccount(key, userId) {
  if (!/^hyper[-_]?tutor/.test(key)) return false;
  // Chat drafts are named after the chat, so there is no telling whose they are. They are the leaving student's or old.
  return key.includes(userId) || key.startsWith("hyper-tutor-chat-draft:") || !UUID.test(key);
}

function clearSettings(userId) {
  try {
    Object.keys(localStorage).filter((key) => belongsToAccount(key, userId)).forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
  } catch (error) {
    console.warn("Unable to clear settings on this device:", error);
  }
}

/** Removes everything the app keeps on this device for the student, including work that was never sent. */
export async function clearDevice(userId) {
  await clearCopies();
  await deleteRecords((key) => key.endsWith(`:${userId}`)).catch((error) => console.warn("Unable to clear study data:", error));
  clearSettings(userId);
}

/** True when the server says the student no longer exists. */
async function isGone() {
  const { error } = await supabase.auth.getUser();
  return error?.code === "user_not_found";
}

/** Deletes the account, then clears this device and signs out. Throws if the account may still exist. */
export async function deleteMyAccount(userId) {
  requireConnection();
  try {
    await ask({ action: "delete", confirm: "DELETE" });
  } catch (error) {
    // The answer can get lost after the account was deleted.
    if (!error.noAnswer && !isConnectionError(error)) throw error;
    if (!(await isGone().catch(() => false))) throw error;
  }
  await releasePushSubscription(userId);
  await clearDevice(userId);
  // Signing out opens /login at once from any other page, which would drop the message shown there.
  window.history.replaceState(null, "", "/login");
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  // The open page can save a setting again while signing out.
  clearSettings(userId);
  // A full page load, so nothing about the student stays in memory.
  window.location.replace("/login?account=deleted");
}
