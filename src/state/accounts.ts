import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthError, isAuthApiError, isAuthRetryableFetchError, User } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Ouderaccounts lopen via Supabase Auth: e-mailadres en wachtwoord. Bij het registreren maakt de
// database zelf een rij in `account` met rol 'ouder' (zie supabase/migrations).

/** `id` is de id van de Supabase-gebruiker. */
export type Account = { id: string; email: string; parentName: string };

/** Fout bij inloggen, registreren of opslaan, met een melding die je aan de ouder kunt laten zien. */
export class AccountError extends Error {}

export const OFFLINE = 'Er is geen verbinding met StoryWalk. Controleer je internet en probeer het opnieuw.';

const LAST_ACCOUNT_KEY = 'storywalk:account';

function toAccount(user: User): Account {
  const naam = typeof user.user_metadata?.naam === 'string' ? user.user_metadata.naam : '';
  return { id: user.id, email: user.email ?? '', parentName: naam };
}

async function remember(account: Account) {
  await AsyncStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify(account)).catch(() => {});
  return account;
}

function explain(error: AuthError): AccountError {
  if (isAuthRetryableFetchError(error)) return new AccountError(OFFLINE);
  if (isAuthApiError(error)) {
    switch (error.code) {
      case 'user_already_exists':
      case 'email_exists':
        return new AccountError('Er is al een account met dit e-mailadres. Log in of gebruik een ander adres.');
      case 'invalid_credentials':
        return new AccountError('Dit e-mailadres of wachtwoord klopt niet.');
      case 'email_not_confirmed':
        return new AccountError('Bevestig eerst je e-mailadres via de link in de mail die je hebt gekregen.');
      case 'weak_password':
        return new AccountError('Dit wachtwoord is te makkelijk te raden. Kies een langer wachtwoord.');
      case 'email_address_invalid':
        return new AccountError('Dit e-mailadres wordt niet geaccepteerd. Controleer of het klopt.');
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
        return new AccountError('Te veel pogingen achter elkaar. Wacht een paar minuten en probeer het opnieuw.');
    }
  }
  return new AccountError('Er ging iets mis. Probeer het opnieuw.');
}

export async function createAccount(email: string, password: string, parentName: string): Promise<Account> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { naam: parentName } },
  });
  if (error) throw explain(error);
  // Supabase geeft geen fout als het adres al bestaat en e-mailbevestiging aanstaat, maar een gebruiker zonder identiteiten.
  if (data.user && data.user.identities?.length === 0) {
    throw new AccountError('Er is al een account met dit e-mailadres. Log in of gebruik een ander adres.');
  }
  if (!data.session || !data.user) {
    throw new AccountError('Je account is gemaakt. Bevestig je e-mailadres via de link in de mail en log daarna in.');
  }
  return remember(toAccount(data.user));
}

export async function signIn(email: string, password: string): Promise<Account> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw explain(error);
  return remember(toAccount(data.user));
}

/** De ouder die op dit toestel is ingelogd. */
export async function currentAccount(): Promise<Account | null> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return remember(toAccount(data.session.user));
  // Zonder internet kan een verlopen login niet worden ververst, maar hij blijft wel bewaard.
  // De app werkt dan verder met de laatst bekende ouder; Supabase ververst de login zodra er weer verbinding is.
  if (error && isAuthRetryableFetchError(error)) {
    const raw = await AsyncStorage.getItem(LAST_ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  }
  return null;
}

/** Wordt aangeroepen als de login verloopt of op een andere manier wordt beëindigd. */
export function onSignedOut(callback: () => void) {
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') callback();
  });
  return () => data.subscription.unsubscribe();
}

export async function signOut() {
  await AsyncStorage.removeItem(LAST_ACCOUNT_KEY).catch(() => {});
  // Alleen op dit toestel uitloggen. Dat lukt ook zonder internet.
  await supabase.auth.signOut({ scope: 'local' });
}

/** Verwijdert de ouder, de kinderen die alleen bij deze ouder horen en de login. Log daarna uit met signOut. */
export async function removeAccount() {
  const { error } = await supabase.rpc('verwijder_mijn_account');
  if (error) {
    console.warn(`[account] ${error.message}`);
    throw new AccountError(/fetch|network|timeout/i.test(error.message) ? OFFLINE : 'Het account kon niet worden verwijderd. Probeer het opnieuw.');
  }
}
