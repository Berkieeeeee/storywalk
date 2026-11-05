import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { State } from './AppState';

const PIN_KEY = 'storywalk.parent.pin';
const stateKey = (accountId: string) => `storywalk:state:${accountId}`;

/** De kinderen, stapjes en voortgang van één ouderaccount. */
export async function loadState(accountId: string): Promise<State | null> {
  const raw = await AsyncStorage.getItem(stateKey(accountId));
  return raw ? (JSON.parse(raw) as State) : null;
}

export async function saveState(accountId: string, state: State) {
  await AsyncStorage.setItem(stateKey(accountId), JSON.stringify(state));
}

export async function clearState(accountId: string) {
  await AsyncStorage.removeItem(stateKey(accountId));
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
