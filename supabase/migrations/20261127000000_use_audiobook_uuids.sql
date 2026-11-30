-- Rewrite the existing RPC definitions to use audiobooks.id instead of code.
-- Abort rather than partially updating functions if the expected definitions differ.
do $migration$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef(
    'public.sync_storywalk_state(uuid,jsonb,bigint)'::regprocedure
  );
  if position('where a.code = v_item.key' in v_definition) = 0
     or position('where a.code = v_item.value' in v_definition) = 0 then
    raise exception 'Unexpected sync_storywalk_state definition; update this migration manually';
  end if;
  v_definition := replace(
    v_definition,
    'where a.code = v_item.key',
    'where a.id::text = lower(v_item.key)'
  );
  v_definition := replace(
    v_definition,
    'where a.code = v_item.value',
    'where a.id::text = lower(v_item.value)'
  );
  execute v_definition;

  v_definition := pg_get_functiondef(
    'public.sync_storywalk_playback_positions(uuid,jsonb,jsonb)'::regprocedure
  );
  if position('nullif(v_position ->> ''bookCode'', '''') is null' in v_definition) = 0
     or position('v_code := v_position ->> ''bookCode'';' in v_definition) = 0
     or position('where a.code = v_code;' in v_definition) = 0
     or position('select a.code, ap.playback_chapter_index' in v_definition) = 0
     or position('''bookCode'', v_remote.code' in v_definition) = 0 then
    raise exception 'Unexpected sync_storywalk_playback_positions definition; update this migration manually';
  end if;
  v_definition := replace(
    v_definition,
    'nullif(v_position ->> ''bookCode'', '''') is null',
    'coalesce(v_position ->> ''audiobookId'', '''') !~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'''
  );
  v_definition := replace(
    v_definition,
    'v_code := v_position ->> ''bookCode'';',
    'v_audiobook_id := (v_position ->> ''audiobookId'')::uuid;'
  );
  v_definition := replace(
    v_definition,
    'where a.code = v_code;',
    'where a.id = v_audiobook_id;'
  );
  v_definition := replace(v_definition, '  v_code text;', '');
  v_definition := replace(
    v_definition,
    'select a.code, ap.playback_chapter_index',
    'select a.id::text as audiobook_id, ap.playback_chapter_index'
  );
  v_definition := replace(
    v_definition,
    '''bookCode'', v_remote.code',
    '''audiobookId'', v_remote.audiobook_id'
  );
  if position('bookCode' in v_definition) > 0
     or position('a.code' in v_definition) > 0 then
    raise exception 'UUID conversion left audiobook code references in playback RPC';
  end if;
  execute v_definition;
end
$migration$;
