import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppState';

// Het begin van de app, en waar inloggen en registreren op uitkomen. Stuurt de ouder naar het
// eerste wat nog ontbreekt: een account, een kind, een pincode op dit toestel. Daarna de app in.
export default function Index() {
  const { loggedIn, hasPin, state } = useApp();
  if (!loggedIn) return <Redirect href="/welkom" />;
  if (state.children.length === 0) return <Redirect href="/eerste-kind" />;
  if (!hasPin) return <Redirect href="/pincode" />;
  return <Redirect href="/kind" />;
}
