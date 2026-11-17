import { router, useLocalSearchParams } from 'expo-router';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInputInstance, View } from 'react-native';
import { Field, isEmail } from '@/components/Field';
import { SETUP_STEPS } from '@/components/SetupHeader';
import { Button, CircleButton, Screen, Txt } from '@/components/ui';
import { AccountError } from '@/state/accounts';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

const MIN_PASSWORD = 8;

// Stap 1 van een nieuw account. Het kind en de pincode komen daarna, zodra de ouder is ingelogd
// (zie src/app/index.tsx). Zo gaat er niets verloren als het account maken niet lukt.
export default function Registreren() {
  const { register } = useApp();
  const params = useLocalSearchParams<{ email?: string }>();
  const [parentName, setParentName] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Er is al een account met dit adres: de knop onderaan brengt de ouder naar inloggen.
  const [exists, setExists] = useState(false);
  // E-mailbevestiging staat aan in Supabase: het account is er, maar de ouder moet eerst op de link in de mail klikken.
  const [mailSent, setMailSent] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const passwordShort = password.length > 0 && password.length < MIN_PASSWORD;
  const canSubmit = parentName.trim().length >= 2 && isEmail(email) && password.length >= MIN_PASSWORD && !busy;

  const toLogin = () => router.replace({ pathname: '/inloggen', params: isEmail(email) ? { email: email.trim() } : {} });

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setExists(false);
    try {
      await register({ email: email.trim(), password, parentName: parentName.trim() });
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      const reason = e instanceof AccountError ? e.reason : undefined;
      if (reason === 'bevestigen') setMailSent(true);
      else setError(e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');
      setExists(reason === 'bestaat');
      setBusy(false);
    }
  };

  if (mailSent) {
    return (
      <Screen>
        <View className="mt-14 gap-2">
          <Txt variant="title">Kijk in je mail</Txt>
          <Txt color={colors.muted}>
            Je account is gemaakt. We hebben een mail gestuurd naar {email.trim()}. Klik op de link in die mail en log daarna in. Dan voeg je je kind toe en kies je een
            pincode.
          </Txt>
        </View>
        <View className="mt-auto">
          <Button label="Naar inloggen" onPress={toLogin} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow gap-[22px]" keyboardShouldPersistTaps="handled">
          <View className="flex-row items-center gap-3.5">
            <CircleButton icon="back" label="Terug" onPress={() => (router.canGoBack() ? router.back() : router.replace('/welkom'))} />
            <Txt variant="small">Stap 1 van {SETUP_STEPS}</Txt>
          </View>
          <View className="gap-2">
            <Txt variant="title">Maak je account</Txt>
            <Txt color={colors.muted}>Je maakt het account als ouder of verzorger. Daarna voeg je je kind toe en kies je een pincode.</Txt>
          </View>

          <Field
            label="Jouw naam"
            value={parentName}
            onChangeText={setParentName}
            placeholder="Bijvoorbeeld Sanne"
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => emailRef.current?.focus()}
          />
          <Field
            inputRef={emailRef}
            label="E-mailadres"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setExists(false);
            }}
            placeholder="naam@voorbeeld.nl"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            error={exists}
          />
          <View className="gap-2">
            <Field
              inputRef={passwordRef}
              label="Wachtwoord"
              value={password}
              onChangeText={setPassword}
              placeholder={`Minstens ${MIN_PASSWORD} tekens`}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={passwordShort}
            />
            {passwordShort && <Txt variant="small">Nog {MIN_PASSWORD - password.length} tekens.</Txt>}
          </View>
          {error && (
            <Txt color="#B3261E" accessibilityRole="alert">
              {error}
            </Txt>
          )}

          <View className="mt-auto gap-2">
            <Button label={busy ? 'Account wordt gemaakt…' : 'Account maken'} onPress={submit} disabled={!canSubmit} />
            <Pressable accessibilityRole="button" onPress={toLogin} className="h-12 items-center justify-center">
              <Txt variant="label" color={colors.clay}>
                {exists ? 'Inloggen met dit e-mailadres' : 'Ik heb al een account'}
              </Txt>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
