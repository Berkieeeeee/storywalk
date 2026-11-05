import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { Avatar, Button, CircleButton, Screen, Txt } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { useApp } from '@/state/AppState';
import { colors, fonts } from '@/theme';

type Step = 'ouder' | 'pin' | 'pin2' | 'kind';

export default function AccountMaken() {
  const { createAccount } = useApp();
  const [step, setStep] = useState<Step>('ouder');
  const [parentName, setParentName] = useState('');
  const [pin, setPinValue] = useState('');
  const [pin2, setPin2] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [childName, setChildName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('pip');

  const back = () => {
    if (step === 'ouder') router.back();
    else if (step === 'pin') setStep('ouder');
    else if (step === 'pin2') {
      setPin2('');
      setStep('pin');
    } else setStep('pin');
  };

  const onPin = (v: string) => {
    setPinValue(v);
    if (v.length === PIN_LENGTH) setTimeout(() => setStep('pin2'), 150);
  };

  const onPin2 = (v: string) => {
    setPin2(v);
    setMismatch(false);
    if (v.length === PIN_LENGTH) {
      if (v === pin) setTimeout(() => setStep('kind'), 150);
      else {
        setMismatch(true);
        setTimeout(() => {
          setPin2('');
          setPinValue('');
          setStep('pin');
        }, 700);
      }
    }
  };

  const finish = async () => {
    await createAccount({ parentName: parentName.trim(), pin, childName: childName.trim(), avatar });
    router.replace('/kind');
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, gap: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <CircleButton icon="back" label="Terug" onPress={back} />
          <Txt variant="small">Stap {['ouder', 'pin', 'pin2', 'kind'].indexOf(step) + 1} van 4</Txt>
        </View>

        {step === 'ouder' && (
          <>
            <Txt variant="title">Welkom! Hoe heet je?</Txt>
            <Txt color={colors.muted}>Je maakt het account als ouder of verzorger. Je kind gebruikt daarna een eigen profiel.</Txt>
            <Field label="Jouw naam" value={parentName} onChangeText={setParentName} placeholder="Bijvoorbeeld Sanne" />
            <View style={{ marginTop: 'auto' }}>
              <Button label="Verder" onPress={() => setStep('pin')} disabled={parentName.trim().length < 2} />
            </View>
          </>
        )}

        {(step === 'pin' || step === 'pin2') && (
          <>
            <Txt variant="title">{step === 'pin' ? 'Kies een pincode' : 'Herhaal je pincode'}</Txt>
            <Txt color={mismatch ? '#B3261E' : colors.muted}>
              {mismatch
                ? 'De pincodes zijn niet hetzelfde. Probeer het opnieuw.'
                : 'Met deze vier cijfers kom je in de ouderomgeving. Kies iets wat je kind niet weet.'}
            </Txt>
            <View style={{ marginTop: 8 }}>
              <PinDots length={step === 'pin' ? pin.length : pin2.length} error={mismatch} />
            </View>
            <View style={{ marginTop: 'auto' }}>
              <PinPad value={step === 'pin' ? pin : pin2} onChange={step === 'pin' ? onPin : onPin2} />
            </View>
          </>
        )}

        {step === 'kind' && (
          <>
            <Txt variant="title">Wie gaat er lopen?</Txt>
            <Field label="Naam van je kind" value={childName} onChangeText={setChildName} placeholder="Bijvoorbeeld Mila" />
            <Txt variant="label">Kies een figuurtje</Txt>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {(Object.keys(avatars) as AvatarKey[]).map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: avatar === k }}
                  accessibilityLabel={avatars[k].label}
                  onPress={() => setAvatar(k)}
                  style={{ alignItems: 'center', gap: 6 }}
                >
                  <Avatar avatar={k} size={96} border={avatar === k ? colors.orange : colors.line} />
                  <Txt variant="small">{avatars[k].label}</Txt>
                </Pressable>
              ))}
            </View>
            <Txt variant="small">
              StoryWalk bewaart alleen de naam, het aantal stapjes en hoe ver het verhaal is. Die gegevens blijven op dit toestel.
            </Txt>
            <View style={{ marginTop: 'auto' }}>
              <Button label="Account maken" onPress={finish} disabled={childName.trim().length < 1} />
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Field(props: { label: string; value: string; onChangeText: (v: string) => void; placeholder: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label">{props.label}</Txt>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#9C8B7B"
        autoCapitalize="words"
        style={{
          height: 56,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: colors.line,
          backgroundColor: colors.card,
          paddingHorizontal: 16,
          fontFamily: fonts.bodyBold,
          fontSize: 18,
          color: colors.ink,
        }}
      />
    </View>
  );
}
