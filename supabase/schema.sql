-- Daily Lectio: database setup. Paste this whole file into Supabase > SQL Editor and press Run.

-- One row per journal day or saved summary, owned by the signed-in person.
create table if not exists public.entries (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  id         text   not null,              -- e.g. day-2026-11-24, week-2026-11-23, month-2026-11, year-2026
  kind       text   not null,              -- day | week | month | year
  data       jsonb  not null,
  updated_at bigint not null,              -- milliseconds, used to merge edits from different devices
  primary key (user_id, id)
);
create index if not exists entries_user_updated on public.entries (user_id, updated_at);

alter table public.entries enable row level security;

-- Each person can only see and change their own rows.
drop policy if exists "own rows read" on public.entries;
drop policy if exists "own rows insert" on public.entries;
drop policy if exists "own rows update" on public.entries;
drop policy if exists "own rows delete" on public.entries;
create policy "own rows read"   on public.entries for select using (auth.uid() = user_id);
create policy "own rows insert" on public.entries for insert with check (auth.uid() = user_id);
create policy "own rows update" on public.entries for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows delete" on public.entries for delete using (auth.uid() = user_id);

-- Log of summary requests, so one person can't run up the AI bill. Only the server function writes here.
create table if not exists public.summary_log (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  kind       text        not null,
  created_at timestamptz not null default now()
);
create index if not exists summary_log_user_time on public.summary_log (user_id, created_at);
alter table public.summary_log enable row level security;
-- No policies: regular users can't read or write it.

-- Subscriptions (Stripe). Only the server functions write here; each person can read their own row.
create table if not exists public.subscriptions (
  user_id                uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id     text,
  stripe_subscription_id text,
  status                 text not null default 'none',   -- active, trialing, past_due, canceled, ...
  current_period_end     timestamptz,
  updated_at             timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
drop policy if exists "own subscription read" on public.subscriptions;
create policy "own subscription read" on public.subscriptions for select using (auth.uid() = user_id);
