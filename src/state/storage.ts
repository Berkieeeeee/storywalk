import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { State } from './AppState';

const PIN_KEY = 'storywalk.parent.pin';
const cacheKey = (accountId: string) => `storywalk:cache:${accountId}`;

/**
 * Kopie van de gegevens op het toestel, zodat de app ook zonder internet werkt.
 * `state` is wat de app laat zien, `remote` wat de database al heeft. Het verschil
 * wordt verstuurd zodra er weer verbinding is.
 */
export type Cache = { state: State; remote: State };

export async function loadCache(accountId: string): Promise<Cache | null> {
  const raw = await AsyncStorage.getItem(cacheKey(accountId));
  return raw ? (JSON.parse(raw) as Cache) : null;
}

export async function saveCache(accountId: string, cache: Cache) {
  await AsyncStorage.setItem(cacheKey(accountId), JSON.stringify(cache));
}

export async function clearCache(accountId: string) {
  await AsyncStorage.removeItem(cacheKey(accountId));
}

// De pincode hoort bij dit toestel en staat in de beveiligde opslag van de telefoon (Keychain / Keystore).
// SecureStore werkt niet in de browser; daar valt de app terug op gewone opslag,
// alleen bedoeld om te kunnen testen.
export async function getPin() {
  if (Platform.OS === 'web') return AsyncStorage.getItem(PIN_KEY);
  return SecureStore.getItemAsync(PIN_KEY);
}

export async function setPin(pin: string) {
  if (Platform.OS === 'web') return AsyncStorage.setItem(PIN_KEY, pin);
  return SecureStore.setItemAsync(PIN_KEY, pin);
}

export async function deletePin() {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(PIN_KEY);
  return SecureStore.deleteItemAsync(PIN_KEY);
}
