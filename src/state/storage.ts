import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const STATE_KEY = 'storywalk:state:v1';
const PIN_KEY = 'storywalk.parent.pin';

export async function loadJSON<T>(): Promise<T | null> {
  const raw = await AsyncStorage.getItem(STATE_KEY);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function saveJSON(value: unknown) {
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(value));
}

export async function clearAll() {
  await AsyncStorage.removeItem(STATE_KEY);
  await deletePin();
}

// De pincode staat in de beveiligde opslag van de telefoon (Keychain / Keystore).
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

async function deletePin() {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(PIN_KEY);
  return SecureStore.deleteItemAsync(PIN_KEY);
}
