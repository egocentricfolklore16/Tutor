import { createClient } from "npm:@supabase/supabase-js@2";
import { collectAccount, deleteAccount, signedInRecently } from "../_shared/account-data.js";

// Lets a signed-in student download or delete everything stored about them.
// The student always comes from the checked sign-in, never from the request.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

// A copy reads every table, so limit how often one student can ask. Each server instance keeps its own count.
const REQUESTS = 5;
const WINDOW_MS = 10 * 60 * 1000;
const requests = new Map<string, number[]>();
function tooMany(userId: string) {
  const now = Date.now();
  const recent = (requests.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= REQUESTS) return true;
  if (requests.size > 1000) requests.clear();
  requests.set(userId, [...recent, now]);
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: userError } = await admin.auth.getUser(token);
  if (userError || !data?.user) return json({ error: "Please sign in again." }, 401);
  const user = data.user;

  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== "export" && action !== "delete") return json({ error: "Unknown action" }, 400);
  if (action === "delete") {
    if (body.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);
    if (!signedInRecently(token)) return json({ error: "Please confirm it's you first.", code: "sign_in_again" }, 403);
  }
  if (tooMany(user.id)) return json({ error: "You've tried this a few times. Please wait 10 minutes and try again." }, 429);

  try {
    if (action === "export") return json(await collectAccount(admin, user));
    await deleteAccount(admin, user.id);
    return json({ deleted: true });
  } catch (error) {
    console.error(`account-data ${action} failed:`, (error as Error)?.message ?? error);
    return json({
      error: action === "export"
        ? "We couldn't collect all your data. Please try again."
        : "Your account wasn't fully deleted. Some of your data may already be gone. Please try again.",
    }, 500);
  }
});
