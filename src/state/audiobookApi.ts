import Constants from 'expo-constants';
import { AccountError, OFFLINE } from './accounts';
import type { AudiobookDownloadDto, AudiobookDto } from '@/types/audiobook';

function backendUrl(): string {
  const url = Constants.expoConfig?.extra?.backendUrl;
  if (typeof url !== 'string' || !url.trim()) {
    throw new AccountError('BACKEND_URL ontbreekt. Vul deze in .env in en start Expo opnieuw.');
  }
  return url.trim().replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAudiobookDto(value: unknown): value is AudiobookDto {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.description === 'string' &&
    typeof value.fileName === 'string' &&
    typeof value.fileType === 'string' &&
    typeof value.fileSize === 'number' &&
    Number.isInteger(value.fileSize) &&
    value.fileSize >= 0
  );
}

function isAudiobookDownloadDto(value: unknown): value is AudiobookDownloadDto {
  return (
    isRecord(value) &&
    typeof value.downloadUrl === 'string' &&
    typeof value.expiresAt === 'string'
  );
}

async function getJson<T>(path: string, isExpected: (value: unknown) => value is T): Promise<T> {
  const url = `${backendUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new AccountError(OFFLINE);
  }

  if (!response.ok) {
    console.warn(`[audiobook-api] GET ${path} gaf HTTP ${response.status}.`);
    throw new AccountError(`Audioboeken konden niet worden opgehaald (HTTP ${response.status}).`);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    console.warn(`[audiobook-api] GET ${path} gaf geen geldige JSON terug.`);
    throw new AccountError('De backend gaf een ongeldig antwoord.');
  }

  if (!isExpected(data)) {
    console.warn(`[audiobook-api] GET ${path} gaf data met een onverwachte vorm terug.`);
    throw new AccountError('De backend gaf een ongeldig antwoord.');
  }
  return data;
}

/** Haalt de audioboeken en hun metadata uit de backend. */
export function getAudiobooks(): Promise<AudiobookDto[]> {
  return getJson('/audiobooks', (value): value is AudiobookDto[] => Array.isArray(value) && value.every(isAudiobookDto));
}

/** Vraagt een tijdelijke downloadlink aan voor één audioboek. */
export function getAudiobookDownloadUrl(id: string): Promise<AudiobookDownloadDto> {
  if (!id.trim()) throw new AccountError('Het audioboek heeft geen geldig id.');
  return getJson(`/audiobooks/${encodeURIComponent(id)}/download`, isAudiobookDownloadDto);
}
