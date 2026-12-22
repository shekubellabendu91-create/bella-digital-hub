-- Bella Digital Hub customer data schema.
-- Payment state and deliverables must be written only by trusted server-side code
-- using the Supabase service role (never expose that key in browser code).

create table if not exists public.bdh_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_order_id text unique,
  package_name text not null,
  amount_usd numeric(10,2) not null check (amount_usd > 0),
  payment_status text not null default 'waiting',
  deliverable text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bdh_orders enable row level security;

drop policy if exists "customers read own orders" on public.bdh_orders;
create policy "customers read own orders" on public.bdh_orders for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "customers create own orders" on public.bdh_orders;
create policy "customers create own orders" on public.bdh_orders for insert to authenticated
  with check ((select auth.uid()) = user_id and payment_status = 'waiting' and deliverable is null);

-- Remove any prior customer update policy and privileges.
drop policy if exists "customers update own orders" on public.bdh_orders;
revoke update, delete on public.bdh_orders from anon, authenticated;
grant select, insert on public.bdh_orders to authenticated;

create table if not exists public.bdh_support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  question text not null,
  answer text not null,
  created_at timestamptz not null default now()
);
alter table public.bdh_support_messages enable row level security;
drop policy if exists "customers read own support" on public.bdh_support_messages;
create policy "customers read own support" on public.bdh_support_messages for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "customers insert own support" on public.bdh_support_messages;
create policy "customers insert own support" on public.bdh_support_messages for insert to authenticated
  with check ((select auth.uid()) = user_id);
grant select, insert on public.bdh_support_messages to authenticated;
