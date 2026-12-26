import supabase from "./supabase.js";
import { releasePushSubscription } from "./push.js";
import { hasConnection } from "./connection.js";
import { clearDecks, syncReviews } from "./offlineReviews.js";

const CLEANUP_TIMEOUT_MS = 1500;

/**
 * Sign out of this app. The push subscription is released and waiting reviews are sent first,
 * because both require the user's session; the timeout stops them from blocking sign-out.
 */
export async function signOutUser(userId) {
  await Promise.race([
    Promise.allSettled([
      releasePushSubscription(userId),
      userId && hasConnection() ? syncReviews(userId) : null,
    ]),
    new Promise((resolve) => setTimeout(resolve, CLEANUP_TIMEOUT_MS)),
  ]);
  await clearDecks();

  try {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
  } catch {
    await supabase.auth.signOut({ scope: "local" });
  }
}
