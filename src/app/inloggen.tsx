import { router, useLocalSearchParams } from 'expo-router';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInputInstance, View } from 'react-native';
import { Field, isEmail } from '@/components/Field';
import { Button, CircleButton, Screen, Txt } from '@/components/ui';
import { AccountError } from '@/state/accounts';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Na het inloggen kijkt src/app/index.tsx wat er nog ontbreekt: een kind, of een pincode op dit toestel.
export default function Inloggen() {
  const { login } = useApp();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const canSubmit = isEmail(email) && password.length > 0 && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow gap-[22px]" keyboardShouldPersistTaps="handled">
          <CircleButton icon="back" label="Terug" onPress={() => (router.canGoBack() ? router.back() : router.replace('/welkom'))} />
          <View className="gap-2">
            <Txt variant="title">Inloggen</Txt>
            <Txt color={colors.muted}>Log in met het e-mailadres en wachtwoord van je ouderaccount.</Txt>
          </View>

          <Field
            label="E-mailadres"
            value={email}
            onChangeText={setEmail}
            placeholder="naam@voorbeeld.nl"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Field
            inputRef={passwordRef}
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
            onSubmitEditing={submit}
            error={!!error}
          />
          {error && (
            <Txt color="#B3261E" accessibilityRole="alert">
              {error}
            </Txt>
          )}

          <View className="mt-auto gap-2">
            <Button label={busy ? 'Bezig met inloggen…' : 'Inloggen'} onPress={submit} disabled={!canSubmit} />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace({ pathname: '/registreren', params: isEmail(email) ? { email: email.trim() } : {} })}
              className="h-12 items-center justify-center"
            >
              <Txt variant="label" color={colors.clay}>
                Nog geen account? Maak er een
              </Txt>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
