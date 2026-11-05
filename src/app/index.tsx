import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppState';

export default function Index() {
  const { hasAccount } = useApp();
  return <Redirect href={hasAccount ? '/kind' : '/welkom'} />;
}
