import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Field } from '@/components/Field';
import { ParentGate, ParentHeader } from '@/components/ouder';
import { PIN_LENGTH, PinDots, PinPad, useWaitSeconds, waitMessage } from '@/components/PinPad';
import { PillButton, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { listenTime } from '@/data/tijd';
import { AccountError } from '@/state/accounts';
import { Child, todayKey, useApp } from '@/state/AppState';
import { getExpoPushTokenForTesting, registerPushNotifications, sendTestPushNotification } from '@/state/pushNotifications';
import { plank } from '@/theme';

// Na het uitloggen of verwijderen stuurt src/app/_layout.tsx terug naar het begin; de schermen
// van de ouderomgeving zijn dan niet meer te zien.
export default function Toezicht() {
  const { state, parentUnlocked, email, logout } = useApp();

  if (!parentUnlocked) {
    return (
      <SafeAreaView className="flex-1 bg-plank-paper">
        <ParentGate onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-4 px-6 pt-3 pb-7">
        <ParentHeader title="Ouderlijk toezicht" subtitle="Oudercode, luistertijd, privacy en je account" />

        <ChangePin />

        <PushNotificationsCard />

        <Card title="Luistertijd">
          {state.children.length === 0 && <T size={14}>Er is nog geen kind toegevoegd.</T>}
          {state.children.map((c) => (
            <ListenRow key={c.id} child={c} />
          ))}
        </Card>

        <Card title="Privacy">
          <T size={14}>
            StoryWalk bewaart alleen de naam, het figuurtje, het aantal stapjes per dag, de luistertijd en hoe ver elk verhaal is. Die gegevens staan bij je account in
            de beveiligde database van StoryWalk, zodat je op een andere telefoon kunt inloggen. Alleen jij kunt ze zien. Je wachtwoord wordt niet zelf bewaard, alleen
            een controlewaarde waaruit het niet terug te halen is. De oudercode verlaat de telefoon niet en staat in de beveiligde opslag ervan.
          </T>
        </Card>

        <Card title="Account">
          <T size={14}>Ingelogd als {email}</T>
          <PillButton label="Uitloggen" variant="secondary" height={46} size={16} onPress={() => logout()} className="border border-plank-line" />
          <View className="h-px bg-plank-line" />
          <DeleteAccount />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function PushNotificationsCard() {
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [testToken, setTestToken] = useState<string | null>(null);

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setError(false);
    try {
      const enabled = await registerPushNotifications();
      setRegistered(enabled);
      setMessage(
        enabled
          ? 'Pushmeldingen zijn op deze telefoon ingeschakeld.'
          : 'Meldingen zijn niet toegestaan. Je kunt dit wijzigen in de instellingen van je telefoon.',
      );
      setError(!enabled);
    } catch (e) {
      console.warn('[notifications] Push registration failed.', e);
      setMessage(e instanceof Error ? e.message : 'Pushmeldingen instellen is niet gelukt.');
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setError(false);
    try {
      await sendTestPushNotification();
      setMessage('De testmelding is verstuurd. Het kan even duren voordat die aankomt.');
    } catch (e) {
      console.warn('[notifications] Test push failed.', e);
      setMessage(e instanceof Error ? e.message : 'De testmelding kon niet worden verstuurd.');
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const showTestToken = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setError(false);
    try {
      const token = await getExpoPushTokenForTesting();
      if (!token) {
        setMessage('Meldingen zijn niet toegestaan. Je kunt dit wijzigen in de instellingen van je telefoon.');
        setError(true);
        return;
      }
      setTestToken(token);
      setMessage('Houd de token ingedrukt om hem te kopiëren naar Expo’s push testformulier.');
    } catch (e) {
      console.warn('[notifications] Could not get an Expo test token.', e);
      setMessage(e instanceof Error ? e.message : 'Het Expo-testtoken kon niet worden opgehaald.');
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Pushmeldingen">
      <T size={14}>Kies zelf of StoryWalk meldingen op deze telefoon mag laten zien.</T>
      <PillButton
        label={busy ? 'Even wachten…' : 'Pushmeldingen inschakelen'}
        variant="secondary"
        height={46}
        size={16}
        onPress={() => void enable()}
        disabled={busy}
        className="border border-plank-line"
      />
      {__DEV__ && (
        <PillButton
          label={busy ? 'Even wachten…' : 'Expo-testtoken tonen'}
          variant="secondary"
          height={46}
          size={16}
          onPress={() => void showTestToken()}
          disabled={busy}
          className="border border-plank-line"
        />
      )}
      {__DEV__ && testToken && (
        <T size={12} className="break-all" selectable>
          {testToken}
        </T>
      )}
      {registered && (
        <PillButton
          label="Testmelding sturen"
          variant="secondary"
          height={46}
          size={16}
          onPress={() => void sendTest()}
          disabled={busy}
          className="border border-plank-line"
        />
      )}
      {message && (
        <T size={14} color={error ? '#B3261E' : plank.text} accessibilityRole={error ? 'alert' : undefined}>
          {message}
        </T>
      )}
    </Card>
  );
}

// Verwijderen kan niet ongedaan worden gemaakt; daarom eerst het wachtwoord van het account,
// niet alleen de pincode. Eerst uit de database; lukt dat niet (bijvoorbeeld geen internet),
// dan blijft alles zoals het was.
function DeleteAccount() {
  const { checkPassword, deleteAccount, logout } = useApp();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = () => {
    setOpen(false);
    setPassword('');
    setError(null);
  };

  const remove = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await checkPassword(password))) {
        setError('Dit wachtwoord klopt niet.');
        setBusy(false);
        return;
      }
      await deleteAccount();
      await logout();
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} className="self-start py-1.5">
        <T size={15} weight="extra" color="#B3261E">
          Account verwijderen
        </T>
      </Pressable>
    );
  }

  return (
    <>
      <T size={15} weight="extra" color={plank.title}>
        Account verwijderen
      </T>
      <T size={14}>
        Je account en alle kinderen, stapjes, luistertijd en stickers worden definitief verwijderd. Dit kan niet ongedaan worden gemaakt. Vul ter controle het
        wachtwoord van je account in.
      </T>
      <Field
        label="Wachtwoord"
        value={password}
        onChangeText={setPassword}
        placeholder="Je wachtwoord"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={remove}
        error={!!error}
      />
      {error && (
        <T size={14} color="#B3261E" accessibilityRole="alert">
          {error}
        </T>
      )}
      <PillButton label={busy ? 'Bezig met verwijderen…' : 'Definitief verwijderen'} variant="danger" height={46} size={16} onPress={remove} disabled={!password || busy} />
      <Pressable accessibilityRole="button" onPress={cancel} disabled={busy} className="self-center py-1.5">
        <T size={15} weight="extra" color={plank.accent}>
          Annuleren
        </T>
      </Pressable>
    </>
  );
}

type PinStep = 'idle' | 'current' | 'new' | 'repeat' | 'saved';

// Een nieuwe oudercode kiezen kan alleen met de huidige, zodat een kind dat de ouderomgeving open
// aantreft de ouder niet kan buitensluiten.
function ChangePin() {
  const { changePin, verifyPin, pinLockedUntil } = useApp();
  const [step, setStep] = useState<PinStep>('idle');
  const [first, setFirst] = useState('');
  const [value, setValue] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [wrong, setWrong] = useState(false);
  const wait = useWaitSeconds(pinLockedUntil);
  const locked = step === 'current' && wait > 0;

  const onChange = async (v: string) => {
    if (locked) return;
    setValue(v);
    setMismatch(false);
    setWrong(false);
    if (v.length < PIN_LENGTH) return;
    if (step === 'current') {
      if (await verifyPin(v)) {
        setValue('');
        setStep('new');
      } else {
        setWrong(true);
        setTimeout(() => setValue(''), 600);
      }
      return;
    }
    if (step === 'new') {
      setFirst(v);
      setTimeout(() => {
        setValue('');
        setStep('repeat');
      }, 150);
      return;
    }
    if (v === first) {
      await changePin(v);
      setValue('');
      setStep('saved');
    } else {
      setMismatch(true);
      setTimeout(() => {
        setValue('');
        setFirst('');
        setStep('new');
      }, 700);
    }
  };

  return (
    <Card title="Oudercode">
      {step === 'idle' || step === 'saved' ? (
        <>
          <T size={14}>{step === 'saved' ? 'De nieuwe oudercode is bewaard.' : 'Met deze vier cijfers open je de ouderomgeving. Kies iets wat je kind niet weet.'}</T>
          <PillButton label="Oudercode wijzigen" variant="secondary" height={46} size={16} onPress={() => setStep('current')} className="border border-plank-line" />
        </>
      ) : (
        <>
          <T size={14} color={mismatch || wrong || locked ? '#B3261E' : plank.text} accessibilityRole={mismatch || wrong || locked ? 'alert' : undefined}>
            {locked
              ? waitMessage(wait)
              : wrong
                ? 'Die oudercode klopt niet'
                : mismatch
                  ? 'De codes zijn niet hetzelfde. Probeer het opnieuw.'
                  : step === 'current'
                    ? 'Vul eerst je huidige oudercode in'
                    : step === 'new'
                      ? 'Kies een nieuwe oudercode'
                      : 'Herhaal de nieuwe oudercode'}
          </T>
          <PinDots length={value.length} error={mismatch || wrong} />
          <PinPad value={value} onChange={onChange} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setValue('');
              setFirst('');
              setWrong(false);
              setMismatch(false);
              setStep('idle');
            }}
            className="self-center py-1.5"
          >
            <T size={15} weight="extra" color={plank.accent}>
              Annuleren
            </T>
          </Pressable>
        </>
      )}
    </Card>
  );
}

function ListenRow({ child }: { child: Child }) {
  const week = Array.from({ length: 7 }).reduce<number>((sum, _, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return sum + (child.listened[todayKey(d)] ?? 0);
  }, 0);
  return (
    <View className="flex-row items-center gap-3">
      <Avatar avatar={child.avatar} size={36} />
      <T size={15} weight="bold" className="flex-1">
        {child.name}
      </T>
      <View className="items-end">
        <T size={13} weight="extra" color={plank.accent}>
          Vandaag {listenTime(child.listened[todayKey()] ?? 0)}
        </T>
        <T size={12}>Deze week {listenTime(week)}</T>
      </View>
    </View>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl border border-plank-line bg-plank-cardSoft p-4">
      <T size={16} weight="extra" color={plank.title}>
        {title}
      </T>
      {children}
    </View>
  );
}
