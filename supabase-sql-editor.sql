-- STORYWALK: SQL Editor setup
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> New query, then Run.
-- Back up production data first. This migration removes the legacy plaintext parents.lock_pin column.
-- It is safe on a fresh project. If upgrading an existing legacy installation, run
-- supabase/migrations/20261113120000_koppeling_app.sql first so the legacy backfill columns exist.
-- This file creates database objects only; deploy Edge Functions separately.

-- StoryWalk's account data is synchronized by the authenticated storywalk-sync Edge Function.
-- The parent PIN stays in device secure storage; only a future salted hash may be stored here.

create table if not exists public.parents (
  id uuid primary key references auth.users(id) on delete cascade,
  name varchar(255) not null,
  lock_pin_hash text,
  created_at timestamptz not null default now(),
  app_state jsonb not null default '{"parentName":null,"children":[]}'::jsonb,
  sync_revision bigint not null default 0
);
alter table public.parents drop column if exists lock_pin;
alter table public.parents add column if not exists lock_pin_hash text;
alter table public.parents add column if not exists app_state jsonb not null default '{"parentName":null,"children":[]}'::jsonb;
alter table public.parents add column if not exists sync_revision bigint not null default 0;

create table if not exists public.audiobooks (
  id uuid primary key default gen_random_uuid(),
  code text,
  title varchar(255) not null,
  description text,
  cover_image_path varchar(500),
  storage_path varchar(500) not null,
  duration_seconds integer not null,
  file_size_bytes bigint not null,
  created_at timestamptz not null default now()
);
alter table public.audiobooks add column if not exists code text;
create unique index if not exists audiobooks_code_unique on public.audiobooks(code);

create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parents(id) on delete cascade,
  name varchar(255) not null,
  total_steps bigint not null default 0,
  created_at timestamptz not null default now(),
  avatar text,
  daily_goal integer not null default 500,
  balance_tasks boolean not null default true,
  fast_tasks boolean not null default false,
  active_audiobook_code text
);
alter table public.children add column if not exists avatar text;
alter table public.children add column if not exists daily_goal integer not null default 500;
alter table public.children add column if not exists balance_tasks boolean not null default true;
alter table public.children add column if not exists fast_tasks boolean not null default false;
alter table public.children add column if not exists active_audiobook_code text;

create index if not exists idx_children_parent_id on public.children(parent_id);

create table if not exists public.audiobook_progress (
  child_id uuid not null references public.children(id) on delete cascade,
  audiobook_id uuid not null references public.audiobooks(id) on delete cascade,
  progress_seconds integer not null default 0,
  completed boolean not null default false,
  last_listened_at timestamptz,
  updated_at timestamptz not null default now(),
  chapter_index integer not null default 0,
  saved_steps bigint not null default 0,
  sticker_earned_at timestamptz,
  primary key (child_id, audiobook_id)
);
alter table public.audiobook_progress add column if not exists chapter_index integer not null default 0;
alter table public.audiobook_progress add column if not exists saved_steps bigint not null default 0;
alter table public.audiobook_progress add column if not exists sticker_earned_at timestamptz;
create index if not exists idx_audiobook_progress_child_id on public.audiobook_progress(child_id);

create table if not exists public.child_step_days (
  child_id uuid not null references public.children(id) on delete cascade,
  date date not null,
  step_count bigint not null check (step_count >= 0),
  primary key (child_id, date)
);

create table if not exists public.child_listening_days (
  child_id uuid not null references public.children(id) on delete cascade,
  date date not null,
  seconds bigint not null check (seconds >= 0),
  primary key (child_id, date)
);

create table if not exists public.child_audiobook_unlocks (
  child_id uuid not null references public.children(id) on delete cascade,
  audiobook_id uuid not null references public.audiobooks(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (child_id, audiobook_id)
);

create table if not exists public.child_audiobook_goals (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  audiobook_id uuid not null references public.audiobooks(id) on delete cascade,
  target_total_steps bigint not null check (target_total_steps > 0),
  status varchar(20) not null default 'active'
    check (status in ('active', 'achieved', 'cancelled')),
  created_at timestamptz not null default now(),
  achieved_at timestamptz
);
create unique index if not exists one_active_goal_per_child
  on public.child_audiobook_goals(child_id) where status = 'active';
create index if not exists idx_child_goals_child_id on public.child_audiobook_goals(child_id);
create index if not exists idx_child_goals_audiobook_id on public.child_audiobook_goals(audiobook_id);

create table if not exists public.rewards (
  id uuid primary key default gen_random_uuid(),
  code text,
  name varchar(255) not null,
  description text,
  reward_type varchar(50) not null check (reward_type in ('character', 'cosmetic', 'sticker')),
  model_asset_key varchar(255),
  sticker_asset_key varchar(255),
  created_at timestamptz not null default now()
);
alter table public.rewards add column if not exists code text;
create unique index if not exists rewards_code_unique on public.rewards(code);

create table if not exists public.child_rewards (
  child_id uuid not null references public.children(id) on delete cascade,
  reward_id uuid not null references public.rewards(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (child_id, reward_id)
);
create index if not exists idx_child_rewards_child_id on public.child_rewards(child_id);

-- A parent has one profile row, created automatically with Supabase Auth.
create or replace function public.create_storywalk_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.parents (id, name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'naam'), ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists storywalk_parent_after_signup on auth.users;
create trigger storywalk_parent_after_signup
  after insert on auth.users
  for each row execute function public.create_storywalk_parent();

insert into public.parents (id, name)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'naam'), ''), split_part(coalesce(u.email, ''), '@', 1))
from auth.users u
on conflict (id) do nothing;

alter table public.parents enable row level security;
alter table public.children enable row level security;
alter table public.audiobooks enable row level security;
alter table public.audiobook_progress enable row level security;
alter table public.child_step_days enable row level security;
alter table public.child_listening_days enable row level security;
alter table public.child_audiobook_unlocks enable row level security;
alter table public.child_audiobook_goals enable row level security;
alter table public.rewards enable row level security;
alter table public.child_rewards enable row level security;

drop policy if exists "storywalk parent reads own profile" on public.parents;
create policy "storywalk parent reads own profile" on public.parents
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "storywalk parent reads own children" on public.children;
create policy "storywalk parent reads own children" on public.children
  for select to authenticated using (parent_id = (select auth.uid()));

drop policy if exists "storywalk reads audiobooks" on public.audiobooks;
create policy "storywalk reads audiobooks" on public.audiobooks
  for select to anon, authenticated using (true);

drop policy if exists "storywalk reads rewards" on public.rewards;
create policy "storywalk reads rewards" on public.rewards
  for select to anon, authenticated using (true);

drop policy if exists "storywalk parent reads child progress" on public.audiobook_progress;
create policy "storywalk parent reads child progress" on public.audiobook_progress
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

drop policy if exists "storywalk parent reads child step days" on public.child_step_days;
create policy "storywalk parent reads child step days" on public.child_step_days
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

drop policy if exists "storywalk parent reads child listening days" on public.child_listening_days;
create policy "storywalk parent reads child listening days" on public.child_listening_days
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

drop policy if exists "storywalk parent reads child audiobook unlocks" on public.child_audiobook_unlocks;
create policy "storywalk parent reads child audiobook unlocks" on public.child_audiobook_unlocks
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

drop policy if exists "storywalk parent reads child goals" on public.child_audiobook_goals;
create policy "storywalk parent reads child goals" on public.child_audiobook_goals
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

drop policy if exists "storywalk parent reads child rewards" on public.child_rewards;
create policy "storywalk parent reads child rewards" on public.child_rewards
  for select to authenticated using (
    exists (select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid()))
  );

revoke all on public.parents, public.children, public.audiobooks, public.audiobook_progress,
  public.child_step_days, public.child_listening_days, public.child_audiobook_unlocks,
  public.child_audiobook_goals, public.rewards, public.child_rewards from anon, authenticated;
grant all on public.parents, public.children, public.audiobooks, public.audiobook_progress,
  public.child_step_days, public.child_listening_days, public.child_audiobook_unlocks,
  public.child_audiobook_goals, public.rewards, public.child_rewards to service_role;

-- The client can only read/write a complete snapshot through this function. It runs in one
-- transaction and checks the caller's Auth identity before touching any profile or child rows.
drop function if exists public.sync_storywalk_state(jsonb);
drop function if exists public.sync_storywalk_state(jsonb, bigint);
create or replace function public.sync_storywalk_state(
  p_parent_id uuid,
  p_state jsonb default null,
  p_expected_revision bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_id uuid := p_parent_id;
  v_state jsonb;
  v_child jsonb;
  v_child_id uuid;
  v_child_ids uuid[] := array[]::uuid[];
  v_item record;
  v_audiobook_id uuid;
  v_sticker_earned boolean;
  v_name text;
  v_revision bigint;
begin
  if coalesce(auth.role(), '') <> 'service_role' or v_parent_id is null then
    raise exception 'Backend service access required' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_parent_id) then
    raise exception 'Parent account not found' using errcode = '42501';
  end if;

  if p_state is null then
    select p.app_state, p.sync_revision into v_state, v_revision
      from public.parents p where p.id = v_parent_id;
    if v_state is null then
      raise exception 'Parent profile not found' using errcode = 'P0002';
    end if;
    return jsonb_build_object('state', v_state, 'revision', v_revision);
  end if;

  if jsonb_typeof(p_state) <> 'object'
     or jsonb_typeof(p_state -> 'children') <> 'array'
     or (p_state -> 'parentName' is not null and jsonb_typeof(p_state -> 'parentName') not in ('string', 'null')) then
    raise exception 'Invalid sync state' using errcode = '22023';
  end if;

  v_name := nullif(trim(p_state ->> 'parentName'), '');
  insert into public.parents (id, name)
  values (v_parent_id, coalesce(v_name, 'Ouder'))
  on conflict (id) do nothing;

  select p.sync_revision into v_revision
    from public.parents p where p.id = v_parent_id for update;
  if p_expected_revision is not null and p_expected_revision <> v_revision then
    raise exception 'Sync revision changed' using errcode = '40001';
  end if;

  for v_child in select value from jsonb_array_elements(p_state -> 'children')
  loop
    if jsonb_typeof(v_child) <> 'object'
       or nullif(trim(v_child ->> 'id'), '') is null
       or nullif(trim(v_child ->> 'name'), '') is null
       or coalesce((v_child ->> 'totalSteps')::bigint, 0) < 0 then
      raise exception 'Invalid child in sync state' using errcode = '22023';
    end if;

    if v_child ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_child_id := (v_child ->> 'id')::uuid;
    elsif v_child ->> 'id' ~ '^[0-9]+$' then
      v_child_id := (
        substr(md5('storywalk-legacy-child:' || v_parent_id::text || ':' || (v_child ->> 'id')), 1, 8) || '-' ||
        substr(md5('storywalk-legacy-child:' || v_parent_id::text || ':' || (v_child ->> 'id')), 9, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || v_parent_id::text || ':' || (v_child ->> 'id')), 13, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || v_parent_id::text || ':' || (v_child ->> 'id')), 17, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || v_parent_id::text || ':' || (v_child ->> 'id')), 21, 12)
      )::uuid;
    else
      raise exception 'Child id must be a UUID' using errcode = '22023';
    end if;

    if exists (select 1 from public.children c where c.id = v_child_id and c.parent_id <> v_parent_id) then
      raise exception 'Child does not belong to this parent' using errcode = '42501';
    end if;

    v_child_ids := array_append(v_child_ids, v_child_id);
    insert into public.children (
      id, parent_id, name, total_steps, avatar, daily_goal, balance_tasks, fast_tasks, active_audiobook_code
    )
    values (
      v_child_id,
      v_parent_id,
      trim(v_child ->> 'name'),
      coalesce((v_child ->> 'totalSteps')::bigint, 0),
      v_child ->> 'avatar',
      coalesce((v_child #>> '{settings,dailyGoal}')::integer, 500),
      coalesce((v_child #>> '{settings,balanceTasks}')::boolean, true),
      coalesce((v_child #>> '{settings,fastTasks}')::boolean, false),
      nullif(v_child ->> 'activeStoryId', '')
    )
    on conflict (id) do update set
      name = excluded.name,
      total_steps = excluded.total_steps,
      avatar = excluded.avatar,
      daily_goal = excluded.daily_goal,
      balance_tasks = excluded.balance_tasks,
      fast_tasks = excluded.fast_tasks,
      active_audiobook_code = excluded.active_audiobook_code
    where public.children.parent_id = v_parent_id;

    delete from public.child_step_days where child_id = v_child_id;
    for v_item in select key, value from jsonb_each_text(coalesce(v_child -> 'days', '{}'::jsonb))
    loop
      insert into public.child_step_days (child_id, date, step_count)
      values (v_child_id, v_item.key::date, v_item.value::bigint);
    end loop;

    delete from public.child_listening_days where child_id = v_child_id;
    for v_item in select key, value from jsonb_each_text(coalesce(v_child -> 'listened', '{}'::jsonb))
    loop
      insert into public.child_listening_days (child_id, date, seconds)
      values (v_child_id, v_item.key::date, v_item.value::bigint);
    end loop;

    for v_item in select key, value from jsonb_each(coalesce(v_child -> 'progress', '{}'::jsonb))
    loop
      select a.id into v_audiobook_id
      from public.audiobooks a
      where a.code = v_item.key or a.id::text = v_item.key
      order by (a.id::text = v_item.key) desc
      limit 1;
      if v_audiobook_id is null then
        continue;
      end if;

      v_sticker_earned := exists (
        select 1
        from jsonb_array_elements_text(coalesce(v_child -> 'stickers', '[]'::jsonb)) as sticker(code)
        where sticker.code = v_item.key
      );
      insert into public.audiobook_progress (
        child_id, audiobook_id, progress_seconds, completed, updated_at,
        chapter_index, saved_steps, sticker_earned_at
      )
      values (
        v_child_id,
        v_audiobook_id,
        0,
        coalesce((v_item.value ->> 'done')::boolean, false),
        now(),
        coalesce((v_item.value ->> 'chapter')::integer, 0),
        coalesce((v_item.value ->> 'bank')::bigint, 0),
        case when v_sticker_earned then now() else null end
      )
      on conflict (child_id, audiobook_id) do update set
        completed = excluded.completed,
        updated_at = excluded.updated_at,
        chapter_index = excluded.chapter_index,
        saved_steps = excluded.saved_steps,
        sticker_earned_at = coalesce(public.audiobook_progress.sticker_earned_at, excluded.sticker_earned_at);
    end loop;

    delete from public.child_audiobook_unlocks where child_id = v_child_id;
    for v_item in
      select value from jsonb_array_elements_text(coalesce(v_child -> 'seenUnlocks', '[]'::jsonb))
    loop
      insert into public.child_audiobook_unlocks (child_id, audiobook_id)
      select v_child_id, a.id from public.audiobooks a where a.code = v_item.value
      on conflict (child_id, audiobook_id) do nothing;
    end loop;

    for v_item in
      select value from jsonb_array_elements_text(coalesce(v_child -> 'stickers', '[]'::jsonb))
    loop
      insert into public.child_rewards (child_id, reward_id)
      select v_child_id, r.id from public.rewards r where r.code = v_item.value
      on conflict (child_id, reward_id) do nothing;
    end loop;
  end loop;

  delete from public.children c
    where c.parent_id = v_parent_id
      and not (c.id = any(v_child_ids));

  update public.parents p set
    name = coalesce(v_name, p.name),
    app_state = p_state,
    sync_revision = p.sync_revision + 1
  where p.id = v_parent_id
  returning p.sync_revision into v_revision;

  return jsonb_build_object('state', p_state, 'revision', v_revision);
end
$$;

revoke execute on function public.sync_storywalk_state(uuid, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.sync_storywalk_state(uuid, jsonb, bigint) to service_role;

create or replace function public.delete_storywalk_account(p_parent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_parent_id is null then
    raise exception 'Backend service access required' using errcode = '42501';
  end if;
  delete from auth.users where id = p_parent_id;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
end
$$;

revoke execute on function public.delete_storywalk_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_storywalk_account(uuid) to service_role;

insert into public.audiobooks (code, title, storage_path, duration_seconds, file_size_bytes)
values
  ('grote-bos', 'Pip en het grote bos', 'grote-bos/', 0, 0),
  ('maanbos', 'Het maanbos', 'maanbos/', 0, 0),
  ('kleine-rivier', 'De kleine rivier', 'kleine-rivier/', 0, 0)
on conflict (code) do update set title = excluded.title;

insert into public.rewards (code, name, reward_type)
values
  ('grote-bos', 'Pip en het grote bos', 'sticker'),
  ('maanbos', 'Het maanbos', 'sticker'),
  ('kleine-rivier', 'De kleine rivier', 'sticker')
on conflict (code) do update set name = excluded.name;

-- Copy profiles and app state from the previous account-based schema when it is present.
-- Child IDs stay numeric in the JSON snapshot for old clients; the sync RPC maps them to UUIDs.
do $$
begin
  if to_regclass('public.account') is not null
     and to_regclass('public.ouderlijk_toezicht') is not null then
    with linked_children as (
      select
        k.account_id,
        o.auth_id as parent_id,
        k.naam,
        k.figuurtje,
        k.actief_boek_id
      from public.ouderlijk_toezicht t
      join public.account o on o.account_id = t.ouder_id and o.rol = 'ouder'
      join public.account k on k.account_id = t.kind_id and k.rol = 'kind'
      where o.auth_id is not null
      order by k.account_id, o.auth_id
    )
    insert into public.children (
      id, parent_id, name, total_steps, avatar, daily_goal, balance_tasks, fast_tasks, active_audiobook_code
    )
    select
      (
        substr(md5('storywalk-legacy-child:' || c.parent_id::text || ':' || c.account_id::text), 1, 8) || '-' ||
        substr(md5('storywalk-legacy-child:' || c.parent_id::text || ':' || c.account_id::text), 9, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || c.parent_id::text || ':' || c.account_id::text), 13, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || c.parent_id::text || ':' || c.account_id::text), 17, 4) || '-' ||
        substr(md5('storywalk-legacy-child:' || c.parent_id::text || ':' || c.account_id::text), 21, 12)
      )::uuid,
      c.parent_id,
      c.naam,
      coalesce((select sum(s.aantal_stappen) from public.stappen s where s.kind_id = c.account_id), 0),
      case when c.figuurtje in ('pip', 'konijn') then c.figuurtje else 'pip' end,
      coalesce(t.dagdoel, 500),
      coalesce(t.balansopdrachten, true),
      coalesce(t.snelle_opdrachten, false),
      b.code
    from linked_children c
    join public.ouderlijk_toezicht t on t.kind_id = c.account_id and t.ouder_id = (
      select a.account_id from public.account a where a.auth_id = c.parent_id and a.rol = 'ouder' limit 1
    )
    left join public.audioboek b on b.boek_id = c.actief_boek_id
    on conflict (id) do nothing;

    update public.parents p
    set app_state = jsonb_build_object(
      'parentName', p.name,
      'children', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', k.account_id::text,
          'name', k.naam,
          'avatar', case when k.figuurtje in ('pip', 'konijn') then k.figuurtje else 'pip' end,
          'settings', jsonb_build_object(
            'dailyGoal', coalesce(t.dagdoel, 500),
            'balanceTasks', coalesce(t.balansopdrachten, true),
            'fastTasks', coalesce(t.snelle_opdrachten, false)
          ),
          'totalSteps', coalesce((select sum(s.aantal_stappen) from public.stappen s where s.kind_id = k.account_id), 0),
          'days', coalesce((
            select jsonb_object_agg(to_char(s.datum::date, 'YYYY-MM-DD'), s.aantal_stappen)
            from public.stappen s where s.kind_id = k.account_id
          ), '{}'::jsonb),
          'listened', coalesce((
            select jsonb_object_agg(to_char(l.datum::date, 'YYYY-MM-DD'), l.seconden)
            from public.luistertijd l where l.kind_id = k.account_id
          ), '{}'::jsonb),
          'seenUnlocks', coalesce((
            select jsonb_agg(u.code)
            from public.ontgrendeling o
            join public.audioboek u on u.boek_id = o.boek_id
            where o.kind_id = k.account_id and u.code is not null
          ), '[]'::jsonb) || '["grote-bos"]'::jsonb,
          'activeStoryId', coalesce((
            select u.code from public.audioboek u where u.boek_id = k.actief_boek_id
          ), 'grote-bos'),
          'progress', coalesce((
            select jsonb_object_agg(u.code, jsonb_build_object(
              'chapter', v.hoofdstuk,
              'bank', v.gespaarde_stappen,
              'done', v.uitgeluisterd
            ))
            from public.voortgang v
            join public.audioboek u on u.boek_id = v.boek_id
            where v.kind_id = k.account_id and u.code is not null
          ), '{}'::jsonb),
          'stickers', coalesce((
            select jsonb_agg(u.code)
            from public.voortgang v
            join public.audioboek u on u.boek_id = v.boek_id
            where v.kind_id = k.account_id and v.sticker_op is not null and u.code is not null
          ), '[]'::jsonb)
        ) order by k.account_id)
        from public.ouderlijk_toezicht t
        join public.account k on k.account_id = t.kind_id and k.rol = 'kind'
        where t.ouder_id = (
          select a.account_id from public.account a where a.auth_id = p.id and a.rol = 'ouder' limit 1
        )
      ), '[]'::jsonb)
    )
    where p.sync_revision = 0
      and p.app_state = '{"parentName":null,"children":[]}'::jsonb;
  end if;
end
$$;

notify pgrst, 'reload schema';
