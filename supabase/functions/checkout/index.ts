// Starts a Stripe checkout for the monthly summaries subscription. Returns the Stripe page to open.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

// ---- shared helpers (same in every function) ----
// Shared helpers for the Daily Lectio server functions.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// The signed-in person making the request, or null.
async function currentUser(req: Request) {
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await client.auth.getUser();
  return user;
}

// People who get summaries without paying (FREE_EMAILS secret, comma separated).
function isFree(email?: string | null) {
  const list = (Deno.env.get("FREE_EMAILS") ?? "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  return !!email && list.includes(email.toLowerCase());
}

async function hasPlus(userId: string, email?: string | null) {
  if (isFree(email)) return true;
  const { data } = await admin().from("subscriptions").select("status,current_period_end").eq("user_id", userId).maybeSingle();
  if (!data) return false;
  const live = ["active", "trialing"].includes(data.status);
  const notExpired = !data.current_period_end || new Date(data.current_period_end).getTime() > Date.now() - 3 * 864e5;
  return live && notExpired;
}

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", { httpClient: Stripe.createFetchHttpClient() });
const cryptoProvider = Stripe.createSubtleCryptoProvider();
// ---- end shared helpers ----

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = await currentUser(req);
  if (!user) return reply(401, { error: "Please sign in." });
  const { returnUrl } = await req.json().catch(() => ({}));
  const back = typeof returnUrl === "string" && returnUrl.startsWith("https://") ? returnUrl : Deno.env.get("APP_URL")!;

  const { data: sub } = await admin().from("subscriptions").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: Deno.env.get("STRIPE_PRICE_ID")!, quantity: 1 }],
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
      ...(sub?.stripe_customer_id ? { customer: sub.stripe_customer_id } : { customer_email: user.email }),
      allow_promotion_codes: true,
      success_url: back + "#subscribed",
      cancel_url: back,
    });
    return reply(200, { url: session.url });
  } catch (_e) {
    return reply(500, { error: "Couldn't start checkout." });
  }
});
