import { Redirect } from 'expo-router';

// Een adres dat niet bestaat: naar het beginscherm, dat bepaalt waar je wel heen mag.
export default function NotFound() {
  return <Redirect href="/" />;
}
