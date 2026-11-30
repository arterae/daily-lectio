// Daily Lectio summary service (Supabase Edge Function).
// Takes a signed-in person's journal text and asks Claude for a weekly, monthly or yearly summary.
// Needs the secret ANTHROPIC_API_KEY (Supabase > Edge Functions > Secrets).
import Anthropic from "npm:@anthropic-ai/sdk@1.13.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@4";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.13.0/helpers/zod";

// ---- shared helpers (same in every function) ----
// Shared helpers for the Daily Lectio server functions.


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
// ---- end shared helpers ----

const DAILY_LIMIT = 20; // summaries per person per day

const Summary = z.object({
  overview: z.string(),
  speaking: z.array(z.string()),
  verses: z.array(z.string()),
  actions: z.array(z.string()),
  prayer: z.array(z.string()),
  answered: z.array(z.string()),
  carry: z.string(),
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  // Who is asking? Only signed-in people can make summaries.
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return reply(401, { error: "Please sign in." });

  if (!(await hasPlus(user.id, user.email))) return reply(402, { error: "Summaries need a subscription." });

  let body: { prompt?: string; kind?: string };
  try { body = await req.json(); } catch { return reply(400, { error: "Bad request" }); }
  const prompt = (body.prompt ?? "").slice(0, 200_000);
  const kind = ["week", "month", "year"].includes(body.kind ?? "") ? body.kind! : "week";
  if (!prompt.trim()) return reply(400, { error: "Nothing to summarize" });

  // Daily limit per person.
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from("summary_log").select("*", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return reply(429, { error: "Daily summary limit reached" });
  await admin.from("summary_log").insert({ user_id: user.id, kind });

  try {
    const response = await anthropic.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: kind === "week" ? "low" : "medium", format: zodOutputFormat(Summary) },
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal") return reply(502, { error: "The summary couldn't be written this time." });
    let text = "";
    for (const block of response.content) if (block.type === "text") text += block.text;
    const parsed = Summary.safeParse(JSON.parse(text));
    if (!parsed.success) return reply(502, { error: "The summary came back in the wrong shape." });
    return reply(200, { summary: parsed.data });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return reply(429, { error: "Busy right now. Try again soon." });
    if (error instanceof Anthropic.AuthenticationError) return reply(500, { error: "The AI key isn't set up correctly." });
    if (error instanceof Anthropic.APIError) return reply(502, { error: `AI service error ${error.status}` });
    return reply(500, { error: "Something went wrong." });
  }
});
