import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Field } from '@/components/Field';
import { ChoosePin } from '@/components/PinPad';
import { Button, CircleButton, Screen, Txt } from '@/components/ui';
import { AccountError } from '@/state/accounts';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Pincode vergeten: wie het wachtwoord van het account weet, mag een nieuwe pincode kiezen.
export default function PincodeVergeten() {
  const { email, checkPassword, changePin, setParentUnlocked } = useApp();
  const [password, setPassword] = useState('');
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const check = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (await checkPassword(password)) setVerified(true);
      else setError('Dit wachtwoord klopt niet.');
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (pin: string) => {
    await changePin(pin);
    // Het wachtwoord klopte, dus de ouderomgeving eronder mag meteen open.
    setParentUnlocked(true);
    back();
  };

  if (verified) {
    return (
      <Screen>
        <CircleButton icon="back" label="Terug" onPress={back} />
        <ChoosePin onDone={save} />
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow gap-[22px]" keyboardShouldPersistTaps="handled">
          <CircleButton icon="back" label="Terug" onPress={back} />
          <View className="gap-2">
            <Txt variant="title">Pincode vergeten?</Txt>
            <Txt color={colors.muted}>Vul het wachtwoord van je account{email ? ` (${email})` : ''} in. Daarna kies je een nieuwe pincode.</Txt>
          </View>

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
            onSubmitEditing={check}
            error={!!error}
          />
          {error && (
            <Txt color="#B3261E" accessibilityRole="alert">
              {error}
            </Txt>
          )}

          <View className="mt-auto">
            <Button label={busy ? 'Bezig met controleren…' : 'Verder'} onPress={check} disabled={!password || busy} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
