// Stripe tells this function when someone subscribes, renews or cancels.
// Deploy with "Enforce JWT verification" turned OFF (Stripe can't sign in).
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

async function save(sub: Stripe.Subscription, userId?: string | null) {
  const id = userId || (sub.metadata?.user_id as string | undefined);
  if (!id) return;
  const end = (sub as unknown as { current_period_end?: number }).current_period_end ??
    (sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  await admin().from("subscriptions").upsert({
    user_id: id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    status: sub.status,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
}

Deno.serve(async (req) => {
  const signature = req.headers.get("Stripe-Signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, cryptoProvider);
  } catch (_e) {
    return new Response("Bad signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.subscription) {
      const sub = await stripe.subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
      await save(sub, s.client_reference_id);
    }
  } else if (event.type.startsWith("customer.subscription.")) {
    await save(event.data.object as Stripe.Subscription);
  }
  return new Response("ok");
});
