import supabase from "./supabase.js";
import { releasePushSubscription } from "./push.js";

const PUSH_CLEANUP_TIMEOUT_MS = 1500;

/**
 * Sign out of this app. The push subscription is released first because deleting
 * its row requires the user's session; the timeout stops it from blocking sign-out.
 */
export async function signOutUser(userId) {
  await Promise.race([
    releasePushSubscription(userId),
    new Promise((resolve) => setTimeout(resolve, PUSH_CLEANUP_TIMEOUT_MS)),
  ]);

  try {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
  } catch {
    await supabase.auth.signOut({ scope: "local" });
  }
}
