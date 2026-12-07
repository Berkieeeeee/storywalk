-- Point rewards for the current UUID-based StoryWalk schema.
-- The API calls purchase_storywalk_reward with its server-only service role.

alter table public.audiobooks
  add column if not exists story_code text;

update public.audiobooks
set story_code = 'grote-bos'
where lower(title) = lower('Pip en het grote bos')
  and story_code is null
  and (select count(*) from public.audiobooks where lower(title) = lower('Pip en het grote bos')) = 1;

update public.audiobooks
set story_code = 'maanbos'
where lower(title) = lower('Het maanbos')
  and story_code is null
  and (select count(*) from public.audiobooks where lower(title) = lower('Het maanbos')) = 1;

update public.audiobooks
set story_code = 'kleine-rivier'
where lower(title) = lower('De kleine rivier')
  and story_code is null
  and (select count(*) from public.audiobooks where lower(title) = lower('De kleine rivier')) = 1;

do $$
declare
  v_missing text;
begin
  select string_agg(required.code, ', ')
    into v_missing
  from unnest(array['grote-bos', 'maanbos', 'kleine-rivier']) as required(code)
  where not exists (
    select 1 from public.audiobooks a where a.story_code = required.code
  );

  if v_missing is not null then
    raise warning 'Assign audiobooks.story_code before using the app. Missing: %', v_missing;
  end if;
end
$$;

create unique index if not exists audiobooks_story_code_unique
  on public.audiobooks (story_code)
  where story_code is not null;

update public.rewards
set reward_cost = 0
where reward_cost is null;

alter table public.rewards
  alter column reward_cost set default 0,
  alter column reward_cost set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.rewards'::regclass
      and conname = 'rewards_reward_cost_nonnegative'
  ) then
    alter table public.rewards
      add constraint rewards_reward_cost_nonnegative check (reward_cost >= 0);
  end if;
end
$$;

create table if not exists public.child_point_transactions (
  transaction_id text primary key,
  child_id uuid not null references public.children (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null check (reason in ('daily_goal', 'reward_purchase')),
  created_at timestamptz not null default now()
);

alter table public.child_point_transactions enable row level security;
revoke all on public.child_point_transactions from anon, authenticated;
grant select, insert on public.child_point_transactions to service_role;

create or replace function public.award_storywalk_daily_goal_points(
  p_child_id uuid,
  p_event_date date
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_daily_goal integer;
  v_step_count bigint;
begin
  select daily_goal into v_daily_goal
  from public.children
  where id = p_child_id;

  if not found or v_daily_goal is null then
    return;
  end if;

  select step_count into v_step_count
  from public.child_step_days
  where child_id = p_child_id and date = p_event_date;

  if coalesce(v_step_count, 0) < v_daily_goal then
    return;
  end if;

  insert into public.child_point_transactions (
    transaction_id, child_id, amount, reason
  )
  values (
    'daily-goal:' || p_child_id::text || ':' || p_event_date::text,
    p_child_id,
    5,
    'daily_goal'
  )
  on conflict (transaction_id) do nothing;
end
$$;

create or replace function public.award_storywalk_daily_goal_points_on_step_day()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.award_storywalk_daily_goal_points(new.child_id, new.date);
  return new;
end
$$;

drop trigger if exists child_step_days_award_storywalk_points
  on public.child_step_days;
create trigger child_step_days_award_storywalk_points
after insert or update of step_count on public.child_step_days
for each row
execute function public.award_storywalk_daily_goal_points_on_step_day();

create or replace function public.purchase_storywalk_reward(
  p_parent_id uuid,
  p_child_id uuid,
  p_reward_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_child_parent_id uuid;
  v_cost integer;
  v_balance bigint;
  v_transaction_id text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Backend service access required' using errcode = '42501';
  end if;

  select parent_id into v_child_parent_id
  from public.children
  where id = p_child_id
  for update;

  if not found or v_child_parent_id <> p_parent_id then
    raise exception 'Child does not belong to this account' using errcode = '42501';
  end if;

  select coalesce(sum(amount), 0) into v_balance
  from public.child_point_transactions
  where child_id = p_child_id;

  if exists (
    select 1
    from public.child_rewards
    where child_id = p_child_id and reward_id = p_reward_id
  ) then
    return jsonb_build_object(
      'purchased', false,
      'already_unlocked', true,
      'points_balance', v_balance
    );
  end if;

  select reward_cost into v_cost
  from public.rewards
  where id = p_reward_id;

  if not found then
    raise exception 'Reward does not exist' using errcode = '22023';
  end if;
  if v_cost is null or v_cost < 0 then
    raise exception 'Reward cost is invalid' using errcode = '22023';
  end if;
  if v_balance < v_cost then
    return jsonb_build_object(
      'purchased', false,
      'already_unlocked', false,
      'points_balance', v_balance
    );
  end if;

  v_transaction_id := 'reward:' || p_child_id::text || ':' || p_reward_id::text;

  if v_cost > 0 then
    insert into public.child_point_transactions (
      transaction_id, child_id, amount, reason
    )
    values (v_transaction_id, p_child_id, -v_cost, 'reward_purchase');
  end if;

  insert into public.child_rewards (child_id, reward_id, unlocked_at)
  values (p_child_id, p_reward_id, now());

  select coalesce(sum(amount), 0) into v_balance
  from public.child_point_transactions
  where child_id = p_child_id;

  return jsonb_build_object(
    'purchased', true,
    'already_unlocked', false,
    'points_balance', v_balance
  );
end
$$;

revoke execute on function public.award_storywalk_daily_goal_points(uuid, date)
  from public, anon, authenticated;
revoke execute on function public.award_storywalk_daily_goal_points_on_step_day()
  from public, anon, authenticated;
revoke execute on function public.purchase_storywalk_reward(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.purchase_storywalk_reward(uuid, uuid, uuid)
  to service_role;

notify pgrst, 'reload schema';
