alter table public.audiobook_progress
  add column if not exists playback_chapter_index integer not null default 0
    check (playback_chapter_index >= 0);
alter table public.audiobook_progress
  add column if not exists playback_position_seconds integer not null default 0
    check (playback_position_seconds >= 0);
alter table public.audiobook_progress
  add column if not exists playback_updated_at timestamptz;

create or replace function public.sync_storywalk_playback_positions(
  p_parent_id uuid,
  p_child_ids jsonb,
  p_positions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_child_id text;
  v_child_id uuid;
  v_hash text;
  v_position jsonb;
  v_audiobook_id uuid;
  v_updated_at timestamptz;
  v_chapter integer;
  v_seconds integer;
  v_code text;
  v_remote record;
  v_result jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_parent_id is null then
    raise exception 'Backend service access required' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_parent_id) then
    raise exception 'Parent account not found' using errcode = '42501';
  end if;
  if p_child_ids is null or jsonb_typeof(p_child_ids) <> 'array' then
    raise exception 'Invalid child list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_child_ids) > 100 then
    raise exception 'Invalid child list' using errcode = '22023';
  end if;
  if p_positions is null or jsonb_typeof(p_positions) <> 'array' then
    raise exception 'Invalid playback positions' using errcode = '22023';
  end if;
  if jsonb_array_length(p_positions) > 5000 then
    raise exception 'Invalid playback positions' using errcode = '22023';
  end if;

  for v_position in select value from jsonb_array_elements(p_positions)
  loop
    if jsonb_typeof(v_position) <> 'object'
       or nullif(v_position ->> 'childId', '') is null
       or nullif(v_position ->> 'bookCode', '') is null
       or coalesce(v_position ->> 'chapterIndex', '') !~ '^[0-9]+$'
       or length(v_position ->> 'chapterIndex') > 10
       or coalesce(v_position ->> 'positionSeconds', '') !~ '^[0-9]+$'
       or length(v_position ->> 'positionSeconds') > 10
       or nullif(v_position ->> 'updatedAt', '') is null then
      raise exception 'Invalid playback position' using errcode = '22023';
    end if;

    v_client_child_id := v_position ->> 'childId';
    if not p_child_ids @> jsonb_build_array(v_client_child_id) then
      raise exception 'Position child is not in the requested child list' using errcode = '22023';
    end if;
    if v_client_child_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_child_id := v_client_child_id::uuid;
    elsif v_client_child_id ~ '^[0-9]+$' then
      v_hash := md5('storywalk-legacy-child:' || p_parent_id::text || ':' || v_client_child_id);
      v_child_id := (
        substr(v_hash, 1, 8) || '-' || substr(v_hash, 9, 4) || '-' ||
        substr(v_hash, 13, 4) || '-' || substr(v_hash, 17, 4) || '-' || substr(v_hash, 21, 12)
      )::uuid;
    else
      raise exception 'Invalid child id' using errcode = '22023';
    end if;

    if not exists (select 1 from public.children c where c.id = v_child_id and c.parent_id = p_parent_id) then
      continue;
    end if;

    v_code := v_position ->> 'bookCode';
    select a.id into v_audiobook_id from public.audiobooks a where a.code = v_code;
    if v_audiobook_id is null then
      continue;
    end if;
    if (v_position ->> 'chapterIndex')::numeric > 2147483647
       or (v_position ->> 'positionSeconds')::numeric > 2147483647 then
      raise exception 'Playback position is out of range' using errcode = '22023';
    end if;
    v_chapter := (v_position ->> 'chapterIndex')::integer;
    v_seconds := (v_position ->> 'positionSeconds')::integer;
    begin
      v_updated_at := (v_position ->> 'updatedAt')::timestamptz;
    exception when others then
      raise exception 'Invalid playback timestamp' using errcode = '22023';
    end;

    insert into public.audiobook_progress (
      child_id, audiobook_id, playback_chapter_index, playback_position_seconds, playback_updated_at, last_listened_at
    )
    values (v_child_id, v_audiobook_id, v_chapter, v_seconds, v_updated_at, v_updated_at)
    on conflict (child_id, audiobook_id) do update set
      playback_chapter_index = excluded.playback_chapter_index,
      playback_position_seconds = excluded.playback_position_seconds,
      playback_updated_at = excluded.playback_updated_at,
      last_listened_at = excluded.playback_updated_at
    where public.audiobook_progress.playback_updated_at is null
       or public.audiobook_progress.playback_updated_at < excluded.playback_updated_at;
  end loop;

  for v_client_child_id in select jsonb_array_elements_text(p_child_ids)
  loop
    if v_client_child_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_child_id := v_client_child_id::uuid;
    elsif v_client_child_id ~ '^[0-9]+$' then
      v_hash := md5('storywalk-legacy-child:' || p_parent_id::text || ':' || v_client_child_id);
      v_child_id := (
        substr(v_hash, 1, 8) || '-' || substr(v_hash, 9, 4) || '-' ||
        substr(v_hash, 13, 4) || '-' || substr(v_hash, 17, 4) || '-' || substr(v_hash, 21, 12)
      )::uuid;
    else
      raise exception 'Invalid child id' using errcode = '22023';
    end if;

    for v_remote in
      select a.code, ap.playback_chapter_index, ap.playback_position_seconds, ap.playback_updated_at
      from public.audiobook_progress ap
      join public.audiobooks a on a.id = ap.audiobook_id
      join public.children c on c.id = ap.child_id
      where c.id = v_child_id and c.parent_id = p_parent_id and ap.playback_updated_at is not null
    loop
      v_result := v_result || jsonb_build_array(jsonb_build_object(
        'childId', v_client_child_id,
        'bookCode', v_remote.code,
        'chapterIndex', v_remote.playback_chapter_index,
        'positionSeconds', v_remote.playback_position_seconds,
        'updatedAt', v_remote.playback_updated_at
      ));
    end loop;
  end loop;

  return v_result;
end
$$;

revoke execute on function public.sync_storywalk_playback_positions(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.sync_storywalk_playback_positions(uuid, jsonb, jsonb) to service_role;
