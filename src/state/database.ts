import { FunctionsFetchError } from '@supabase/supabase-js';
import type { AvatarKey } from '@/data/images';
import type { SyncRequestDTO, SyncResponseDTO } from './dto';
import { AccountError, OFFLINE } from './accounts';
import type { State } from './AppState';
import { supabase } from './supabase';

function throwSyncError(error: { message: string; code?: string }, message: string): never {
  console.warn(`[sync] ${error.code ?? 'error'}: ${error.message}`);
  if (/fetch|network|timeout/i.test(error.message)) throw new AccountError(OFFLINE);
  throw new AccountError(message);
}

const isAvatarKey = (avatar: string): avatar is AvatarKey => avatar === 'pip' || avatar === 'konijn';

async function requestSync(body: SyncRequestDTO): Promise<SyncResponseDTO> {
  const { data, error } = await supabase.functions.invoke<SyncResponseDTO>('storywalk-sync', { body });
  if (error instanceof FunctionsFetchError) throw new AccountError(OFFLINE);
  if (error) throwSyncError(error, 'De gegevens konden niet worden gesynchroniseerd.');
  if (!data || data.online !== true) throw new AccountError('De synchronisatie gaf geen geldig antwoord.');
  return data;
}

/** Reachability check against the authenticated backend, not just the device's network interface. */
export async function checkBackendOnline(): Promise<boolean> {
  try {
    return (await requestSync({ action: 'ping' })).online;
  } catch (error) {
    if (error instanceof AccountError && error.message === OFFLINE) return false;
    throw error;
  }
}

/** Loads the latest complete state from the backend using the signed-in Supabase session. */
export async function loadRemote(): Promise<State> {
  const response = await requestSync({ action: 'load' });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf ongeldige accountgegevens terug.');
  }
  const children = response.state.children.map((child) => {
    if (!isAvatarKey(child.avatar)) {
      throw new AccountError(`De server gaf een onbekend figuurtje terug voor ${child.name}.`);
    }
    return { ...child, avatar: child.avatar };
  });
  return { parentName: response.state.parentName, children };
}

/** Sends the complete local state to the authenticated backend for an atomic per-parent update. */
export async function pushChanges(prev: State, next: State): Promise<void> {
  await requestSync({ action: 'sync', base: prev, state: next });
}

/** Requests a short-lived URL for an audiobook asset. The storage secret stays in the Edge Function. */
export async function audiobestandUrl(boek: string, nummer: number): Promise<{ url: string; verloopt_op: string }> {
  const { data, error } = await supabase.functions.invoke<{ url: string; verloopt_op: string }>('audiobestand-sas-url', {
    body: { boek, nummer },
  });
  if (error instanceof FunctionsFetchError) throw new AccountError(OFFLINE);
  if (error || !data) throwSyncError(error ?? { message: 'Geen antwoord van audiobestand-sas-url' }, 'Het audiobestand kon niet worden opgehaald.');
  return data;
}
