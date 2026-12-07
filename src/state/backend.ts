import { supabase } from './supabase';
export { newUuid } from '@/data/uuid';

const API_URL = process.env.EXPO_PUBLIC_STORYWALK_API_URL?.replace(/\/+$/, '');

export class BackendApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export async function backendRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<T> {
  if (!API_URL) {
    throw new BackendApiError('EXPO_PUBLIC_STORYWALK_API_URL ontbreekt.');
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw new BackendApiError(error.message);
  const token = data.session?.access_token;
  if (!token) throw new BackendApiError('Je bent niet ingelogd.', 401);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch (error) {
    throw new BackendApiError(error instanceof Error ? error.message : 'Netwerkfout.');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new BackendApiError('De backend gaf een ongeldig antwoord.', response.status);
    }
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
        ? payload.message
        : `Backendverzoek mislukt (${response.status}).`;
    throw new BackendApiError(message, response.status);
  }
  return payload as T;
}
