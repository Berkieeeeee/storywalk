import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { State } from './AppState';

const pinKey = (accountId: string) => `storywalk.pin.${accountId}`;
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

// De pincode hoort bij deze ouder op dit toestel en staat in de beveiligde opslag van de telefoon
// (Keychain / Keystore). Logt er een andere ouder in, dan kiest die een eigen pincode.
// SecureStore werkt niet in de browser; daar valt de app terug op gewone opslag,
// alleen bedoeld om te kunnen testen.
export async function getPin(accountId: string) {
  if (Platform.OS === 'web') return AsyncStorage.getItem(pinKey(accountId));
  return SecureStore.getItemAsync(pinKey(accountId));
}

export async function setPin(accountId: string, pin: string) {
  if (Platform.OS === 'web') return AsyncStorage.setItem(pinKey(accountId), pin);
  return SecureStore.setItemAsync(pinKey(accountId), pin);
}

export async function deletePin(accountId: string) {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(pinKey(accountId));
  return SecureStore.deleteItemAsync(pinKey(accountId));
}
