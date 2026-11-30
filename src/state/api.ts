import { supabase } from './supabase';

const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL?.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly offline = false,
  ) {
    super(message);
  }
}

function responseMessage(payload: unknown, fallback: string) {
  if (typeof payload === 'object' && payload !== null && 'message' in payload) {
    const message = payload.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.every((item) => typeof item === 'string')) return message.join(', ');
  }
  return fallback;
}

export async function requestApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (!backendUrl) throw new ApiError('EXPO_PUBLIC_BACKEND_URL ontbreekt. Stel de URL van de NestJS-backend in en start Expo opnieuw.');

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.warn(`[api] Supabase-sessie ophalen mislukt: ${error.message}`);
    if (/fetch|network|timeout/i.test(error.message)) throw new ApiError('Er is geen verbinding met StoryWalk.', true);
    throw new ApiError('De login kon niet worden gecontroleerd. Log opnieuw in.');
  }
  if (!data.session?.access_token) throw new ApiError('Je login is verlopen. Log opnieuw in.');

  let response: Response;
  try {
    const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
    response = await fetch(`${backendUrl}/api${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
        Authorization: `Bearer ${data.session.access_token}`,
      },
    });
  } catch (e) {
    console.warn('[api] Backend request failed before receiving a response.', e);
    throw new ApiError('Er is geen verbinding met StoryWalk.', true);
  }

  let text: string;
  try {
    text = await response.text();
  } catch (e) {
    console.warn('[api] Backend response could not be read.', e);
    throw new ApiError('Er is geen verbinding met StoryWalk.', true);
  }
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) throw new ApiError('De backend gaf een ongeldig antwoord terug.');
      payload = text;
    }
  }
  if (!response.ok) {
    const message =
      typeof payload === 'string'
        ? payload
        : responseMessage(payload, `Backend-aanvraag mislukt (HTTP ${response.status}).`);
    if (response.status >= 500) {
      console.warn(`[api] HTTP ${response.status}: ${message}`);
      throw new ApiError('Er is geen verbinding met StoryWalk.', true);
    }
    if (response.status === 401) throw new ApiError('Je login is verlopen. Log opnieuw in.');
    throw new ApiError(message);
  }
  if (payload === undefined) return undefined as T;
  return payload as T;
}
