import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppState';

export default function Index() {
  const { loggedIn, hasPin } = useApp();
  if (!loggedIn) return <Redirect href="/welkom" />;
  // Na het inloggen kiest de ouder eerst een pincode voor de ouderomgeving.
  return <Redirect href={hasPin ? '/kind' : '/pincode'} />;
}
