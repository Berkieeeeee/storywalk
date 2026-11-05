import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Field, isEmail } from '@/components/Field';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { Avatar, Button, CircleButton, Screen, Txt } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { AccountError } from '@/state/accounts';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

type Step = 'ouder' | 'kind' | 'pin' | 'pin2' | 'account';
const STEPS: Step[] = ['ouder', 'kind', 'pin', 'pin2', 'account'];
const MIN_PASSWORD = 8;

export default function Registreren() {
  const { register } = useApp();
  const [step, setStep] = useState<Step>('ouder');
  const [parentName, setParentName] = useState('');
  const [childName, setChildName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('pip');
  const [pin, setPinValue] = useState('');
  const [pin2, setPin2] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => {
    if (step === 'ouder') return router.canGoBack() ? router.back() : router.replace('/welkom');
    if (step === 'pin2') setPin2('');
    if (step === 'pin') setPinValue('');
    setStep(STEPS[STEPS.indexOf(step) - 1]);
  };

  const onPin = (v: string) => {
    setPinValue(v);
    if (v.length === PIN_LENGTH) setTimeout(() => setStep('pin2'), 150);
  };

  const onPin2 = (v: string) => {
    setPin2(v);
    setMismatch(false);
    if (v.length < PIN_LENGTH) return;
    if (v === pin) {
      setTimeout(() => setStep('account'), 150);
      return;
    }
    setMismatch(true);
    setTimeout(() => {
      setPin2('');
      setPinValue('');
      setStep('pin');
    }, 700);
  };

  const passwordShort = password.length > 0 && password.length < MIN_PASSWORD;
  const canSubmit = isEmail(email) && password.length >= MIN_PASSWORD && !busy;

  const finish = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await register({
        email: email.trim(),
        password,
        parentName: parentName.trim(),
        pin,
        childName: childName.trim(),
        avatar,
      });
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
          <View className="flex-row items-center gap-3.5">
            <CircleButton icon="back" label="Terug" onPress={back} />
            <Txt variant="small">
              Stap {STEPS.indexOf(step) + 1} van {STEPS.length}
            </Txt>
          </View>

          {step === 'ouder' && (
            <>
              <Txt variant="title">Welkom! Hoe heet je?</Txt>
              <Txt color={colors.muted}>Je maakt het account als ouder of verzorger. Je kind gebruikt daarna een eigen profiel.</Txt>
              <Field label="Jouw naam" value={parentName} onChangeText={setParentName} placeholder="Bijvoorbeeld Sanne" autoCapitalize="words" autoComplete="name" />
              <View className="mt-auto">
                <Button label="Verder" onPress={() => setStep('kind')} disabled={parentName.trim().length < 2} />
              </View>
            </>
          )}

          {step === 'kind' && (
            <>
              <Txt variant="title">Wie gaat er lopen?</Txt>
              <Field label="Naam van je kind" value={childName} onChangeText={setChildName} placeholder="Bijvoorbeeld Mila" autoCapitalize="words" />
              <Txt variant="label">Kies een figuurtje</Txt>
              <View className="flex-row gap-4">
                {(Object.keys(avatars) as AvatarKey[]).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: avatar === k }}
                    accessibilityLabel={avatars[k].label}
                    onPress={() => setAvatar(k)}
                    className="items-center gap-1.5"
                  >
                    <Avatar avatar={k} size={96} border={avatar === k ? colors.orange : colors.line} />
                    <Txt variant="small">{avatars[k].label}</Txt>
                  </Pressable>
                ))}
              </View>
              <View className="mt-auto">
                <Button label="Verder" onPress={() => setStep('pin')} disabled={childName.trim().length < 1} />
              </View>
            </>
          )}

          {(step === 'pin' || step === 'pin2') && (
            <>
              <Txt variant="title">{step === 'pin' ? 'Kies een pincode' : 'Herhaal je pincode'}</Txt>
              <Txt color={mismatch ? '#B3261E' : colors.muted}>
                {mismatch
                  ? 'De pincodes zijn niet hetzelfde. Probeer het opnieuw.'
                  : 'Met deze vier cijfers kom je op deze telefoon in de ouderomgeving. Kies iets wat je kind niet weet.'}
              </Txt>
              <View className="mt-2">
                <PinDots length={step === 'pin' ? pin.length : pin2.length} error={mismatch} />
              </View>
              <View className="mt-auto">
                <PinPad value={step === 'pin' ? pin : pin2} onChange={step === 'pin' ? onPin : onPin2} />
              </View>
            </>
          )}

          {step === 'account' && (
            <>
              <Txt variant="title">Je account</Txt>
              <Txt color={colors.muted}>Hiermee log je in als ouder. De stapjes en verhalen van je kind worden bewaard bij je account.</Txt>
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
              />
              <Field
                label="Wachtwoord"
                value={password}
                onChangeText={setPassword}
                placeholder={`Minstens ${MIN_PASSWORD} tekens`}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="go"
                onSubmitEditing={finish}
                error={passwordShort}
              />
              {passwordShort && <Txt variant="small">Nog {MIN_PASSWORD - password.length} tekens.</Txt>}
              {error && (
                <Txt color="#B3261E" accessibilityRole="alert">
                  {error}
                </Txt>
              )}
              <View className="mt-auto gap-2">
                <Button label={busy ? 'Account wordt gemaakt…' : 'Account maken'} onPress={finish} disabled={!canSubmit} />
                <Pressable accessibilityRole="button" onPress={() => router.replace('/inloggen')} className="h-12 items-center justify-center">
                  <Txt variant="label" color={colors.clay}>
                    Ik heb al een account
                  </Txt>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
