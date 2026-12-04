-- Verbindt de bestaande StoryWalk-kindaccounts met de UUID-kindprofielen die
-- child_rewards gebruikt. Bestaande profielen blijven ongemoeid totdat ze expliciet
-- aan een StoryWalk-account zijn gekoppeld.

alter table public.parents
  add column if not exists auth_user_id uuid references auth.users (id) on delete cascade;

create unique index if not exists parents_auth_user_id_uniek
  on public.parents (auth_user_id)
  where auth_user_id is not null;

alter table public.children
  add column if not exists storywalk_account_id integer
  references public.account (account_id) on delete cascade;

create unique index if not exists children_storywalk_account_id_uniek
  on public.children (storywalk_account_id)
  where storywalk_account_id is not null;

alter table public.rewards
  add column if not exists points_cost integer not null default 0;

update public.rewards set points_cost = 0 where points_cost is null;
alter table public.rewards alter column points_cost set default 0;
alter table public.rewards alter column points_cost set not null;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.rewards'::regclass
      and conname = 'rewards_points_cost_nonnegative'
  ) then
    alter table public.rewards
      add constraint rewards_points_cost_nonnegative check (points_cost >= 0);
  end if;
end
$$;

create table if not exists public.child_point_transactions (
  transaction_id text primary key,
  child_id uuid not null references public.children (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null,
  created_at timestamptz not null default now()
);

create or replace function public.ensure_storywalk_parent(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_id uuid;
begin
  if public.mijn_account_id() is null then
    raise exception 'Er is geen ouderaccount voor deze gebruiker' using errcode = '42501';
  end if;

  select id into v_parent_id
  from public.parents
  where auth_user_id = auth.uid();

  if v_parent_id is not null then
    return v_parent_id;
  end if;

  insert into public.parents (id, name, auth_user_id)
  values (auth.uid(), trim(p_name), auth.uid())
  on conflict (id) do update
    set name = excluded.name,
        auth_user_id = excluded.auth_user_id
  returning id into v_parent_id;

  return v_parent_id;
end
$$;

create or replace function public.is_my_reward_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.children c
    join public.parents p on p.id = c.parent_id
    where c.id = p_child_id and p.auth_user_id = auth.uid()
  )
$$;

-- Nieuwe kinderen worden in beide bestaande datamodellen aangemaakt en meteen gekoppeld.
create or replace function public.voeg_kind_toe(p_naam text, p_figuurtje text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ouder integer := public.mijn_account_id();
  v_parent uuid;
  v_kind integer;
  v_ouder_naam text;
begin
  if v_ouder is null then
    raise exception 'Er is geen ouderaccount voor deze gebruiker' using errcode = '42501';
  end if;

  select naam into v_ouder_naam from public.account where account_id = v_ouder;
  v_parent := public.ensure_storywalk_parent(v_ouder_naam);

  insert into public.account (naam, rol, figuurtje)
  values (trim(p_naam), 'kind', p_figuurtje)
  returning account_id into v_kind;

  insert into public.ouderlijk_toezicht (ouder_id, kind_id)
  values (v_ouder, v_kind);

  insert into public.children (
    id, parent_id, name, avatar, total_steps, daily_goal, balance_tasks, fast_tasks, storywalk_account_id
  )
  values (
    gen_random_uuid(), v_parent, trim(p_naam), p_figuurtje, 0, 500, true, false, v_kind
  );

  return v_kind;
end
$$;

create or replace function public.purchase_storywalk_reward(p_child_id uuid, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cost integer;
  v_balance bigint;
  v_transaction_id text;
begin
  if not public.is_my_reward_child(p_child_id) then
    raise exception 'Dit kind hoort niet bij jouw account' using errcode = '42501';
  end if;

  -- Serialize purchases for this child so concurrent requests cannot overspend.
  perform 1 from public.children where id = p_child_id for update;

  select coalesce(sum(amount), 0) into v_balance
  from public.child_point_transactions
  where child_id = p_child_id;

  if exists (
    select 1 from public.child_rewards
    where child_id = p_child_id and reward_id = p_reward_id
  ) then
    return jsonb_build_object('purchased', false, 'already_unlocked', true, 'points_balance', v_balance);
  end if;

  select points_cost into v_cost from public.rewards where id = p_reward_id;
  if not found then
    raise exception 'Deze beloning bestaat niet' using errcode = '22023';
  end if;
  if v_cost < 0 then
    raise exception 'De prijs van deze beloning is ongeldig' using errcode = '22023';
  end if;
  if v_balance < v_cost then
    return jsonb_build_object('purchased', false, 'already_unlocked', false, 'points_balance', v_balance);
  end if;

  v_transaction_id := 'reward:' || p_child_id::text || ':' || p_reward_id::text;

  if v_cost > 0 then
    insert into public.child_point_transactions (transaction_id, child_id, amount, reason)
    values (v_transaction_id, p_child_id, -v_cost, 'beloning');
  end if;

  insert into public.child_rewards (child_id, reward_id, unlocked_at)
  values (p_child_id, p_reward_id, now());

  select coalesce(sum(amount), 0) into v_balance
  from public.child_point_transactions
  where child_id = p_child_id;

  return jsonb_build_object('purchased', true, 'already_unlocked', false, 'points_balance', v_balance);
end
$$;

alter table public.children enable row level security;
alter table public.rewards enable row level security;
alter table public.child_rewards enable row level security;
alter table public.child_point_transactions enable row level security;

drop policy if exists "storywalk reads rewards" on public.rewards;
create policy "storywalk reads rewards" on public.rewards
  for select to authenticated using (true);

drop policy if exists "storywalk reads own reward children" on public.children;
create policy "storywalk reads own reward children" on public.children
  for select to authenticated using (public.is_my_reward_child(id));
drop policy if exists "storywalk updates own reward children" on public.children;
create policy "storywalk updates own reward children" on public.children
  for update to authenticated
  using (public.is_my_reward_child(id))
  with check (public.is_my_reward_child(id));
drop policy if exists "storywalk restricts reward children" on public.children;
create policy "storywalk restricts reward children" on public.children
  as restrictive for all to authenticated
  using (public.is_my_reward_child(id))
  with check (public.is_my_reward_child(id));

drop policy if exists "storywalk reads own unlocked rewards" on public.child_rewards;
create policy "storywalk reads own unlocked rewards" on public.child_rewards
  for select to authenticated using (public.is_my_reward_child(child_id));
drop policy if exists "storywalk restricts unlocked rewards" on public.child_rewards;
create policy "storywalk restricts unlocked rewards" on public.child_rewards
  as restrictive for all to authenticated
  using (public.is_my_reward_child(child_id))
  with check (public.is_my_reward_child(child_id));

drop policy if exists "storywalk reads own point transactions" on public.child_point_transactions;
create policy "storywalk reads own point transactions" on public.child_point_transactions
  for select to authenticated using (public.is_my_reward_child(child_id));
drop policy if exists "storywalk inserts own point transactions" on public.child_point_transactions;
create policy "storywalk inserts own point transactions" on public.child_point_transactions
  for insert to authenticated with check (public.is_my_reward_child(child_id));
drop policy if exists "storywalk restricts point transactions" on public.child_point_transactions;
create policy "storywalk restricts point transactions" on public.child_point_transactions
  as restrictive for all to authenticated
  using (public.is_my_reward_child(child_id))
  with check (public.is_my_reward_child(child_id));

grant select on public.rewards, public.children, public.child_rewards, public.child_point_transactions to authenticated;
grant update (name, avatar, daily_goal, balance_tasks, fast_tasks) on public.children to authenticated;
grant insert on public.child_point_transactions to authenticated;
grant execute on function public.ensure_storywalk_parent(text) to authenticated;
grant execute on function public.is_my_reward_child(uuid) to authenticated;
grant execute on function public.purchase_storywalk_reward(uuid, uuid) to authenticated;
revoke execute on function public.ensure_storywalk_parent(text) from public, anon;
revoke execute on function public.is_my_reward_child(uuid) from public, anon;
revoke execute on function public.purchase_storywalk_reward(uuid, uuid) from public, anon;
