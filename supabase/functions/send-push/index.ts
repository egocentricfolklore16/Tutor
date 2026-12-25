import { createClient } from "npm:@supabase/supabase-js@^2.43.0";
import webpush from "npm:web-push@^3.6.7";
import { buildPushPayload, skipReason } from "../_shared/push-rules.js";

interface SendPushRequest {
  notificationId?: string;
  userId?: string;
  payload?: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    type?: string;
    conversationId?: string;
    actorId?: string;
    groupId?: string;
  };
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
      },
    });
  }

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
  };

  let adminClient: any = null;
  let claimedId: string | null = null;
  const finish = async (status: string) => {
    if (!claimedId) return;
    const { error } = await adminClient
      .from("in_app_notifications")
      .update({ delivery_status: status, pushed_at: status === "sent" ? new Date().toISOString() : null })
      .eq("id", claimedId);
    if (error) console.error("Could not record push status:", error);
  };
  const skipped = async (reason: string) => {
    await finish("skipped");
    return new Response(JSON.stringify({ success: true, message: `Skipped: ${reason}` }), { status: 200, headers: corsHeaders });
  };

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") || "";
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "";
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:support@hypertutor.app";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ success: false, message: "Missing Supabase env vars" }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    // The database calls this function with the cron secret when a notification is created.
    const isDatabaseCall = safeEqual(
      Deno.env.get("CRON_SECRET") || "",
      req.headers.get("x-cron-secret") || ""
    );
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader && !isDatabaseCall) {
      return new Response(
        JSON.stringify({ success: false, message: "Missing Authorization header" }),
        { status: 401, headers: corsHeaders }
      );
    }

    const token = authHeader.replace(/^Bearer\s+/i, "");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

    adminClient = createClient(supabaseUrl, serviceRoleKey);

    let body: SendPushRequest = {};
    try {
      body = await req.json();
    } catch (_e) {
      // Body optional
    }

    let targetUserId = body.userId;
    let callingUser: { id: string } | null = null;

    if (!isDatabaseCall && !safeEqual(token, serviceRoleKey)) {
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const {
        data: { user },
        error: userError,
      } = await userClient.auth.getUser();

      if (userError || !user) {
        return new Response(
          JSON.stringify({ success: false, message: "Unauthorized user" }),
          { status: 401, headers: corsHeaders }
        );
      }

      callingUser = user;

      if (body.userId && body.userId !== user.id) {
        return new Response(
          JSON.stringify({
            success: false,
            message: "Forbidden: Cannot send push notification to another user",
          }),
          { status: 403, headers: corsHeaders }
        );
      }

      if (!targetUserId) {
        targetUserId = user.id;
      }
    }

    let notifRow: any = null;

    if (body.notificationId) {
      const { data: nData } = await adminClient
        .from("in_app_notifications")
        .select("*")
        .eq("id", body.notificationId)
        .single();

      if (nData) {
        if (callingUser && nData.user_id !== callingUser.id) {
          return new Response(
            JSON.stringify({
              success: false,
              message: "Forbidden: Cannot access another user's notification",
            }),
            { status: 403, headers: corsHeaders }
          );
        }

        notifRow = nData;
        targetUserId = nData.user_id;

        // Claim the row first so two simultaneous calls can't both send it.
        const { data: claimed, error: claimError } = await adminClient
          .from("in_app_notifications")
          .update({ delivery_status: "sending" })
          .eq("id", nData.id)
          .in("delivery_status", ["pending", "failed"])
          .select("id");
        if (claimError) throw claimError;
        if (!claimed?.length) {
          return new Response(
            JSON.stringify({ success: true, message: "Notification already processed", status: nData.delivery_status }),
            { status: 200, headers: corsHeaders }
          );
        }
        claimedId = nData.id;
      }
    }

    if (!targetUserId) {
      return new Response(JSON.stringify({ success: false, message: "Target userId is required" }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const [{ data: pref }, { data: profile }] = await Promise.all([
      adminClient.from("notification_preferences").select("*").eq("user_id", targetUserId).maybeSingle(),
      adminClient.from("profiles").select("timezone").eq("user_id", targetUserId).maybeSingle(),
    ]);

    const notifType = notifRow?.type || body.payload?.type || "general";
    const actorId = notifRow?.actor_id || body.payload?.actorId;
    const convId = notifRow?.conversation_id || notifRow?.payload?.conversation_id || body.payload?.conversationId;

    if (actorId && actorId === targetUserId) return await skipped("self-action");
    if (notifRow?.is_read) return await skipped("already read");
    const reason = skipReason({ type: notifType, preferences: pref, timezone: profile?.timezone });
    if (reason) return await skipped(reason);

    if (convId) {
      const { data: muteData } = await adminClient
        .from("conversation_mutes")
        .select("muted_until")
        .eq("user_id", targetUserId)
        .eq("conversation_id", convId)
        .maybeSingle();

      if (muteData) {
        const isMuted = !muteData.muted_until || new Date(muteData.muted_until).getTime() > Date.now();
        if (isMuted) return await skipped("conversation muted");
      }
    }

    const { data: subs } = await adminClient
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", targetUserId);

    if (!subs || subs.length === 0) {
      await finish("skipped");
      return new Response(JSON.stringify({ success: false, message: "No push subscriptions registered" }), { status: 200, headers: corsHeaders });
    }

    let icon = "/icons/icon-192.png";
    if (actorId) {
      const { data: actorProf } = await adminClient
        .from("community_profiles")
        .select("user_img")
        .eq("user_id", actorId)
        .maybeSingle();

      if (actorProf?.user_img) {
        icon = actorProf.user_img;
      }
    }

    const notificationPayload = JSON.stringify(
      buildPushPayload({ notification: notifRow, request: body.payload, preferences: pref, icon })
    );

    if (vapidPublicKey && vapidPrivateKey) {
      webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    } else {
      await finish("failed");
      return new Response(JSON.stringify({ success: false, message: "VAPID keys not configured on server" }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    let sent = 0;
    const expiredSubIds: string[] = [];

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
          { TTL: 3600, urgency: "high" }
        );
        sent++;
      } catch (pushErr: any) {
        console.error(`Push dispatch failed for sub ${sub.id}:`, pushErr?.statusCode || pushErr);
        if (pushErr?.statusCode === 404 || pushErr?.statusCode === 410) {
          expiredSubIds.push(sub.id);
        }
      }
    }

    if (expiredSubIds.length > 0) {
      await adminClient.from("push_subscriptions").delete().in("id", expiredSubIds);
    }

    await finish(sent > 0 ? "sent" : "failed");

    return new Response(
      JSON.stringify({
        success: sent > 0,
        sent,
        removedExpired: expiredSubIds.length,
        message: sent > 0 ? "Push notification delivered successfully!" : "Failed to deliver push notification.",
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err: any) {
    console.error("Error in send-push Edge Function:", err);
    await finish("failed");
    return new Response(JSON.stringify({ success: false, message: err.message || "Internal server error" }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
