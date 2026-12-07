import AsyncStorage from '@react-native-async-storage/async-storage';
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
