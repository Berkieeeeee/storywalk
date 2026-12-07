import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthError, isAuthApiError, isAuthRetryableFetchError, User } from '@supabase/supabase-js';
import { backendRequest, BackendApiError } from './backend';
import { supabase } from './supabase';

// Ouderaccounts lopen via Supabase Auth: e-mailadres en wachtwoord. Appgegevens lopen via de
// StoryWalk-backend; de frontend gebruikt Supabase hier alleen voor authenticatie.
import { ApiError, requestApi } from './api';
import { supabase } from './supabase';

// Ouderaccounts lopen via Supabase Auth: e-mailadres en wachtwoord. De migraties maken het
// ouderprofiel; de app synchroniseert accountdata uitsluitend via de NestJS API.

/** `id` is de id van de Supabase-gebruiker. */
export type Account = { id: string; email: string; parentName: string };

/**
 * Fout bij inloggen, registreren of opslaan, met een melding die je aan de ouder kunt laten zien.
 * `reason` zegt wat het scherm ermee kan doen: bij 'bestaat' kan de ouder inloggen, bij 'bevestigen'
 * moet eerst de link in de mail worden geopend.
 */
export class AccountError extends Error {
  constructor(
    message: string,
    readonly reason?: 'bestaat' | 'bevestigen',
  ) {
    super(message);
  }
}

export const OFFLINE = 'Er is geen verbinding met StoryWalk. Controleer je internet en probeer het opnieuw.';
const EXISTS = 'Er is al een account met dit e-mailadres. Log in of gebruik een ander adres.';
const CONFIRM = 'Bevestig eerst je e-mailadres via de link in de mail die je hebt gekregen.';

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
        return new AccountError(EXISTS, 'bestaat');
      case 'invalid_credentials':
        return new AccountError('Dit e-mailadres of wachtwoord klopt niet.');
      case 'email_not_confirmed':
        return new AccountError(CONFIRM, 'bevestigen');
      case 'weak_password':
        return new AccountError('Dit wachtwoord is te makkelijk te raden. Kies een langer wachtwoord.');
      case 'email_address_invalid':
        return new AccountError('Dit e-mailadres wordt niet geaccepteerd. Controleer of het klopt.');
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
        return new AccountError('Te veel pogingen achter elkaar. Wacht een paar minuten en probeer het opnieuw.');
    }
  }
  console.warn(`[account] ${error.code ?? error.name}: ${error.message}`);
  return new AccountError('Er ging iets mis. Probeer het opnieuw.');
}

export async function createAccount(email: string, password: string, parentName: string): Promise<Account> {
  const address = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: address,
    password,
    options: { data: { naam: parentName } },
  });
  // Bestaat het adres al, dan geeft Supabase een fout of, als e-mailbevestiging aanstaat, een gebruiker zonder identiteiten.
  const exists = error
    ? isAuthApiError(error) && (error.code === 'user_already_exists' || error.code === 'email_exists')
    : data.user?.identities?.length === 0;
  if (exists) {
    // Misschien is het account bij een eerdere poging al gemaakt. Klopt het wachtwoord, dan gaat de ouder gewoon verder.
    const again = await supabase.auth.signInWithPassword({ email: address, password });
    if (again.data.session) return remember(toAccount(again.data.session.user));
    throw new AccountError(EXISTS, 'bestaat');
  }
  if (error) throw explain(error);
  if (!data.session || !data.user) {
    throw new AccountError('Je account is gemaakt. Bevestig je e-mailadres via de link in de mail en log daarna in.', 'bevestigen');
  }
  return remember(toAccount(data.user));
}

export async function signIn(email: string, password: string): Promise<Account> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw explain(error);
  return remember(toAccount(data.user));
}

/** Of dit het wachtwoord van de ouder is. Daarmee kan een vergeten pincode opnieuw worden gekozen. */
export async function checkPassword(email: string, password: string): Promise<boolean> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return true;
  if (isAuthApiError(error) && error.code === 'invalid_credentials') return false;
  throw explain(error);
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
  try {
    await backendRequest('/api/sync', { method: 'POST', body: { action: 'delete-account' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Onbekende fout.';
    console.warn(`[account] ${message}`);
    if (error instanceof BackendApiError && /fetch|network|timeout|netwerk/i.test(error.message)) {
      throw new AccountError(OFFLINE);
    }
    throw new AccountError('Het account kon niet worden verwijderd. Probeer het opnieuw.');
    await requestApi<void>('/sync', { method: 'POST', body: JSON.stringify({ action: 'delete-account' }) });
  } catch (error) {
    if (error instanceof ApiError) throw new AccountError(error.offline ? OFFLINE : error.message);
    throw error;
  }
}
