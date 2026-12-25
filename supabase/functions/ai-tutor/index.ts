// Thin adapter kept for browsers still running an older version of the app, which call /functions/v1/ai-tutor.
// All tutor logic lives in ai-tutor-chat; this only translates the request/response shape and forwards the JWT.
import { toActions, toLegacyBody } from "./adapt.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const UPSTREAM_TIMEOUT_MS = 120_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", ...extra } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    let body: unknown = null;
    try {
      body = await req.json();
    } catch (_e) {
      body = null;
    }
    const legacy = toLegacyBody(body);
    if (!legacy) return json({ error: "Invalid request body" }, 400);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    let upstream: Response;
    try {
      upstream = await fetch(`${SUPABASE_URL}/functions/v1/ai-tutor-chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
          apikey: SUPABASE_ANON_KEY ?? "",
        },
        body: JSON.stringify(legacy),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const text = await upstream.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch (_e) {
      data = null;
    }

    if (!upstream.ok || !data || typeof data !== "object") {
      const retryAfter = upstream.headers.get("Retry-After");
      return json(
        data && typeof data === "object" && data.error ? data : { error: "The AI tutor is unavailable right now. Please try again." },
        upstream.ok ? 502 : upstream.status,
        retryAfter ? { "Retry-After": retryAfter } : {},
      );
    }

    return json({ ...data, actions: toActions(data.actions_taken) });
  } catch (err) {
    console.error("ai-tutor adapter error:", String(err));
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return json({ error: aborted ? "The tutor took too long to answer. Please try again." : "Something went wrong. Please try again." }, aborted ? 504 : 500);
  }
});
