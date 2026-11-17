import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { authStorage } from './storage';

// De sleutels staan in .env (zie .env.example). De publishable key mag in de app staan:
// wat een ouder mag zien en wijzigen, regelt de database zelf met Row Level Security.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error('EXPO_PUBLIC_SUPABASE_URL en EXPO_PUBLIC_SUPABASE_KEY ontbreken. Kopieer .env.example naar .env en start Expo opnieuw.');
}

export const supabase = createClient(url, key, {
  auth: {
    // De login blijft bewaard, zodat de ouder niet elke keer opnieuw hoeft in te loggen. Op de
    // telefoon staat hij in de beveiligde opslag (zie authStorage in storage.ts).
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Ververs de login alleen terwijl de app op de voorgrond staat.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => {
    if (status === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
