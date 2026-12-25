import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { processVerifiedPayment, processRefundedPayment, timingSafeEqualStrings, webhookStatusFor } from "../_shared/payment-processor.ts";

async function verifyPaystackSignature(
  rawBody: string,
  signature: string | null,
  secretKey: string
): Promise<boolean> {
  if (!signature) return false;

  const encoder = new TextEncoder();
  const keyData = encoder.encode(secretKey);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );

  const signatureBytes = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(rawBody)
  );

  const hashArray = Array.from(new Uint8Array(signatureBytes));
  const hexHash = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

  return timingSafeEqualStrings(hexHash.toLowerCase(), signature.toLowerCase());
}

Deno.serve(async (req) => {
  try {
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      console.error("Missing PAYSTACK_SECRET_KEY environment variable");
      return new Response("Server configuration error", { status: 500 });
    }

    const signature = req.headers.get("x-paystack-signature");
    const rawBody = await req.text();

    // Verify webhook signature on raw body BEFORE parsing JSON
    const isValidSignature = await verifyPaystackSignature(
      rawBody,
      signature,
      paystackSecretKey
    );

    if (!isValidSignature) {
      console.warn("Invalid Paystack webhook signature");
      return new Response("Unauthorized signature mismatch", { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;

    const eventData = payload.data;
    const reference = eventData?.reference;

    if (event === "charge.success" || event === "charge.failed") {
      if (eventData && reference && typeof reference === "string" && reference.trim()) {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

        if (!supabaseUrl || !supabaseServiceRoleKey) {
          console.error("Missing Supabase settings: the payment event was not recorded");
          return new Response("Server configuration error", { status: 500 });
        }
        const supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey);
        try {
          await processVerifiedPayment({
            supabaseClient,
            reference: reference.trim(),
            paystackData: eventData,
          });
        } catch (procErr: any) {
          // Rejections (a failed charge, a wrong amount) are final and acknowledged. Anything else
          // is temporary: a 500 makes Paystack send the event again, so a paid charge isn't lost.
          const status = webhookStatusFor(procErr);
          console.warn(`Payment event ${event} was not applied (${status}):`, procErr.message);
          if (status !== 200) return new Response("Temporary error", { status });
        }
      } else {
        console.warn(`Paystack webhook event ${event} received without valid reference or data payload`);
      }
    } else if (event === "charge.refunded" || event === "refund.processed") {
      if (eventData && reference && typeof reference === "string" && reference.trim()) {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

        if (!supabaseUrl || !supabaseServiceRoleKey) {
          console.error("Missing Supabase settings: the payment event was not recorded");
          return new Response("Server configuration error", { status: 500 });
        }
        const supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey);
        try {
          await processRefundedPayment({
            supabaseClient,
            reference: reference.trim(),
            paystackData: eventData,
          });
        } catch (refundErr: any) {
          const status = webhookStatusFor(refundErr);
          console.warn(`Refund event ${event} was not applied (${status}):`, refundErr.message);
          if (status !== 200) return new Response("Temporary error", { status });
        }
      } else {
        console.warn(`Paystack webhook event ${event} received without valid reference or data payload`);
      }
    }

    return new Response(JSON.stringify({ status: "success" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error processing Paystack webhook:", error);
    return new Response("Temporary error", { status: 500 });
  }
});
