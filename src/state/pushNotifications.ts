import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { requestApi } from './api';

const TOKEN_KEY = 'storywalk:expo-push-token';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function getExpoPushToken(): Promise<string | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Pushmeldingen zijn alleen beschikbaar in de mobiele app.');
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'StoryWalk',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  let permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted) permissions = await Notifications.requestPermissionsAsync();
  if (!permissions.granted) return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof projectId !== 'string' || projectId.length === 0) {
    throw new Error('Het EAS-project-ID ontbreekt in de Expo-configuratie.');
  }

  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Requests permission and registers this installation's Expo token with StoryWalk. */
export async function registerPushNotifications(): Promise<boolean> {
  const expoPushToken = await getExpoPushToken();
  if (!expoPushToken) return false;

  const response = await requestApi<{ registered: boolean }>('/notifications/push-token', {
    method: 'PUT',
    body: JSON.stringify({ expoPushToken, platform: Platform.OS }),
  });
  if (response?.registered !== true) {
    throw new Error('De backend heeft het push-token niet bevestigd.');
  }

  await AsyncStorage.setItem(TOKEN_KEY, expoPushToken);
  return true;
}

/** Gets a token for manual testing with the Expo push notification tool. */
export async function getExpoPushTokenForTesting() {
  const token = await getExpoPushToken();
  if (__DEV__ && token) console.log(`[notifications] Expo push token: ${token}`);
  return token;
}

/** Removes this installation's token from the account before the user signs out. */
export async function unregisterPushNotifications() {
  const expoPushToken = await AsyncStorage.getItem(TOKEN_KEY);
  if (!expoPushToken) return;

  const response = await requestApi<{ removed: boolean }>('/notifications/push-token', {
    method: 'DELETE',
    body: JSON.stringify({ expoPushToken }),
  });
  if (response?.removed !== true) {
    throw new Error('De backend heeft het verwijderen van het push-token niet bevestigd.');
  }

  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** Sends a fixed, authenticated test message to this account's registered devices. */
export async function sendTestPushNotification() {
  const response = await requestApi<{ accepted: boolean }>('/notifications/test', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (response?.accepted !== true) {
    throw new Error('De backend heeft de testmelding niet bevestigd.');
  }
}
