import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

type ChildState = {
  id: string;
  name: string;
  avatar: string;
  settings: { dailyGoal: number; balanceTasks: boolean; fastTasks: boolean };
  totalSteps: number;
  days: Record<string, number>;
  listened: Record<string, number>;
  seenUnlocks: string[];
  activeStoryId: string;
  progress: Record<string, { chapter: number; bank: number; done: boolean }>;
  stickers: string[];
};

type AppState = {
  parentName: string | null;
  children: ChildState[];
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validNumberRecord(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, n]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        typeof n === 'number' &&
        Number.isSafeInteger(n) &&
        n >= 0,
    )
  );
}

function validState(value: unknown): value is AppState {
  if (
    !isRecord(value) ||
    !(value.parentName === null || (typeof value.parentName === 'string' && value.parentName.length <= 255)) ||
    !Array.isArray(value.children)
  ) {
    return false;
  }
  if (value.children.length > 100) return false;
  const ids = new Set<string>();

  return value.children.every((item) => {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.trim().length === 0) return false;
    if (!/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9]+)$/i.test(item.id)) return false;
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    if (item.name.length > 255 || !Number.isSafeInteger(item.totalSteps) || (item.totalSteps as number) < 0) return false;
    if (!['pip', 'konijn'].includes(String(item.avatar)) || !isRecord(item.settings)) return false;
    if (
      !Number.isSafeInteger(item.settings.dailyGoal) ||
      (item.settings.dailyGoal as number) < 0 ||
      typeof item.settings.balanceTasks !== 'boolean' ||
      typeof item.settings.fastTasks !== 'boolean'
    ) return false;
    if (!validNumberRecord(item.days) || !validNumberRecord(item.listened)) return false;
    if (
      !Array.isArray(item.seenUnlocks) ||
      !item.seenUnlocks.every((code) => typeof code === 'string') ||
      !Array.isArray(item.stickers) ||
      !item.stickers.every((code) => typeof code === 'string') ||
      typeof item.activeStoryId !== 'string' ||
      item.activeStoryId.length > 64 ||
      !isRecord(item.progress)
    ) return false;
    return Object.entries(item.progress).every(
      ([code, progress]) =>
        code.length > 0 &&
        code.length <= 64 &&
        isRecord(progress) &&
        Number.isSafeInteger(progress.chapter) &&
        (progress.chapter as number) >= 0 &&
        Number.isSafeInteger(progress.bank) &&
        (progress.bank as number) >= 0 &&
        typeof progress.done === 'boolean',
    );
  });
}

function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => equal(value, b[i]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  return keysA.length === keysB.length && keysA.every((key, i) => key === keysB[i] && equal(a[key], b[key]));
}

function mergeMap<T>(base: Record<string, T>, next: Record<string, T>, remote: Record<string, T>): Record<string, T> {
  const merged: Record<string, T> = { ...remote };
  for (const key of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (equal(base[key], next[key])) continue;
    if (Object.prototype.hasOwnProperty.call(next, key)) merged[key] = next[key];
    else delete merged[key];
  }
  return merged;
}

function mergeChild(base: ChildState, next: ChildState, remote: ChildState): ChildState {
  const days = mergeMap(base.days, next.days, remote.days);
  return {
    ...remote,
    name: equal(base.name, next.name) ? remote.name : next.name,
    avatar: equal(base.avatar, next.avatar) ? remote.avatar : next.avatar,
    settings: {
      dailyGoal: equal(base.settings.dailyGoal, next.settings.dailyGoal) ? remote.settings.dailyGoal : next.settings.dailyGoal,
      balanceTasks: equal(base.settings.balanceTasks, next.settings.balanceTasks)
        ? remote.settings.balanceTasks
        : next.settings.balanceTasks,
      fastTasks: equal(base.settings.fastTasks, next.settings.fastTasks) ? remote.settings.fastTasks : next.settings.fastTasks,
    },
    days,
    totalSteps: Object.values(days).reduce((sum, count) => sum + count, 0),
    listened: mergeMap(base.listened, next.listened, remote.listened),
    seenUnlocks: [...new Set([...remote.seenUnlocks, ...next.seenUnlocks])],
    activeStoryId: equal(base.activeStoryId, next.activeStoryId) ? remote.activeStoryId : next.activeStoryId,
    progress: mergeMap(base.progress, next.progress, remote.progress),
    stickers: [...new Set([...remote.stickers, ...next.stickers])],
  };
}

function mergeState(base: AppState, next: AppState, remote: AppState): AppState {
  const before = new Map(base.children.map((child) => [child.id, child]));
  const after = new Map(next.children.map((child) => [child.id, child]));
  const latest = new Map(remote.children.map((child) => [child.id, child]));
  const children: ChildState[] = [];

  for (const id of new Set([...before.keys(), ...after.keys(), ...latest.keys()])) {
    const b = before.get(id);
    const n = after.get(id);
    const r = latest.get(id);
    if (!b) {
      const child = n ?? r;
      if (child) children.push(child);
    } else if (!n) {
      continue;
    } else if (!r) {
      if (!equal(b, n)) children.push(n);
    } else {
      children.push(mergeChild(b, n, r));
    }
  }

  return {
    parentName: equal(base.parentName, next.parentName) ? remote.parentName : next.parentName,
    children,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return respond(405, { error: 'Use POST.' });
  const contentLength = Number(req.headers.get('Content-Length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 2_000_000) {
    return respond(413, { error: 'Sync request is too large.' });
  }

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return respond(401, { error: 'Authentication required.' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceRoleKey) {
    console.error('Supabase URL, anon key, or service-role key is not configured for storywalk-sync.');
    return respond(500, { error: 'Sync is not configured.' });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await authClient.auth.getUser(token);
  if (authError || !auth.user) return respond(401, { error: 'Authentication required.' });
  const backend = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return respond(400, { error: 'Request body must be valid JSON.' });
  }
  if (!isRecord(body) || !['ping', 'load', 'sync', 'sync-playback', 'delete-account'].includes(String(body.action))) {
    return respond(400, { error: 'Unknown sync action.' });
  }

  if (body.action === 'ping') return respond(200, { online: true });
  if (body.action === 'delete-account') {
    const { error } = await backend.rpc('delete_storywalk_account', { p_parent_id: auth.user.id });
    if (error) {
      console.error(`delete_storywalk_account failed (${error.code ?? 'unknown'}): ${error.message}`);
      return respond(error.code === '42501' ? 403 : 500, { error: 'The account could not be deleted.' });
    }
    return respond(200, { online: true, deleted: true });
  }

  if (body.action === 'sync-playback') {
    if (
      !Array.isArray(body.childIds) ||
      body.childIds.length > 100 ||
      body.childIds.some((id) => typeof id !== 'string') ||
      !Array.isArray(body.positions) ||
      body.positions.length > 5000
    ) {
      return respond(400, { error: 'Invalid playback positions.' });
    }
    const { data, error } = await backend.rpc('sync_storywalk_playback_positions', {
      p_parent_id: auth.user.id,
      p_child_ids: body.childIds,
      p_positions: body.positions,
    });
    if (error) {
      console.error(`sync_storywalk_playback_positions failed (${error.code ?? 'unknown'}): ${error.message}`);
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : 500;
      return respond(status, { error: 'Playback positions could not be synchronized.' });
    }
    if (!Array.isArray(data)) return respond(500, { error: 'The backend returned invalid playback positions.' });
    return respond(200, { online: true, positions: data });
  }

  let state: AppState | null = null;
  let base: AppState | null = null;
  if (body.action === 'sync') {
    if (!validState(body.state) || !validState(body.base)) return respond(400, { error: 'Invalid application state.' });
    state = body.state;
    base = body.base;
  }

  if (body.action === 'load') {
    const { data, error } = await backend.rpc('sync_storywalk_state', {
      p_parent_id: auth.user.id,
      p_state: null,
      p_expected_revision: null,
    });
    if (error) {
      console.error(`sync_storywalk_state load failed (${error.code ?? 'unknown'}): ${error.message}`);
      return respond(error.code === '42501' ? 403 : 500, { error: 'The account could not be loaded.' });
    }
    if (!isRecord(data) || !validState(data.state)) return respond(500, { error: 'The backend returned invalid account data.' });
    return respond(200, { online: true, state: data.state });
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: current, error: loadError } = await backend.rpc('sync_storywalk_state', {
      p_parent_id: auth.user.id,
      p_state: null,
      p_expected_revision: null,
    });
    if (
      loadError ||
      !isRecord(current) ||
      !validState(current.state) ||
      typeof current.revision !== 'number' ||
      !Number.isSafeInteger(current.revision)
    ) {
      console.error(`sync_storywalk_state read failed: ${loadError?.message ?? 'Invalid state response.'}`);
      return respond(500, { error: 'The current account state could not be loaded.' });
    }

    const merged = mergeState(base!, state!, current.state);
    const { data, error } = await backend.rpc('sync_storywalk_state', {
      p_parent_id: auth.user.id,
      p_state: merged,
      p_expected_revision: current.revision,
    });
    if (!error) {
      if (!isRecord(data) || !validState(data.state)) return respond(500, { error: 'The backend returned invalid account data.' });
      return respond(200, { online: true, state: data.state });
    }
    if (error.code !== '40001') {
      console.error(`sync_storywalk_state write failed (${error.code ?? 'unknown'}): ${error.message}`);
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : 500;
      return respond(status, { error: status === 400 ? 'Invalid application state.' : 'The account could not be synchronized.' });
    }
  }

  return respond(409, { error: 'The account changed repeatedly during sync. Retry shortly.' });
});
