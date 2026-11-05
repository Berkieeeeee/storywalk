import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

// Ouderaccounts. Voorlopig staan ze alleen op dit toestel. Komt er een database,
// dan hoeven alleen deze functies naar de server te gaan.

export type Account = { id: string; email: string; parentName: string };

type StoredAccount = Account & { salt: string; passwordHash: string };

/** Fout bij inloggen of registreren, met een melding die je aan de ouder kunt laten zien. */
export class AccountError extends Error {}

const ACCOUNTS_KEY = 'storywalk:accounts';
const SESSION_KEY = 'storywalk:session';

// Het wachtwoord zelf wordt niet bewaard, alleen een hash met een willekeurige salt.
const hash = (salt: string, password: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + password);
const normalize = (email: string) => email.trim().toLowerCase();
const publicPart = ({ id, email, parentName }: StoredAccount): Account => ({ id, email, parentName });

async function allAccounts(): Promise<StoredAccount[]> {
  const raw = await AsyncStorage.getItem(ACCOUNTS_KEY);
  return raw ? (JSON.parse(raw) as StoredAccount[]) : [];
}

export async function createAccount(email: string, password: string, parentName: string): Promise<Account> {
  const accounts = await allAccounts();
  if (accounts.some((a) => a.email === normalize(email))) {
    throw new AccountError('Er is al een account met dit e-mailadres. Log in of gebruik een ander adres.');
  }
  const salt = Crypto.randomUUID();
  const account: StoredAccount = { id: Crypto.randomUUID(), email: normalize(email), parentName, salt, passwordHash: await hash(salt, password) };
  await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...accounts, account]));
  await AsyncStorage.setItem(SESSION_KEY, account.id);
  return publicPart(account);
}

export async function signIn(email: string, password: string): Promise<Account> {
  const account = (await allAccounts()).find((a) => a.email === normalize(email));
  if (!account || (await hash(account.salt, password)) !== account.passwordHash) {
    throw new AccountError('Dit e-mailadres of wachtwoord klopt niet.');
  }
  await AsyncStorage.setItem(SESSION_KEY, account.id);
  return publicPart(account);
}

/** De ouder die op dit toestel is ingelogd. */
export async function currentAccount(): Promise<Account | null> {
  const id = await AsyncStorage.getItem(SESSION_KEY);
  const account = id ? (await allAccounts()).find((a) => a.id === id) : undefined;
  return account ? publicPart(account) : null;
}

export async function signOut() {
  await AsyncStorage.removeItem(SESSION_KEY);
}

export async function removeAccount(id: string) {
  const accounts = await allAccounts();
  await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts.filter((a) => a.id !== id)));
  await AsyncStorage.removeItem(SESSION_KEY);
}
