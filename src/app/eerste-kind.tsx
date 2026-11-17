import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Field } from '@/components/Field';
import { SetupHeader } from '@/components/SetupHeader';
import { Avatar, Button, Screen, Txt } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { AccountError } from '@/state/accounts';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Een account zonder kind: na het registreren, of als er later geen kind meer is.
// Meer kinderen toevoegen kan daarna in de ouderomgeving (src/app/ouder/kind.tsx).
export default function EersteKind() {
  const { state, addChild } = useApp();
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('pip');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Het kind staat erbij: door naar de volgende stap.
  if (state.children.length > 0) return <Redirect href="/" />;

  const canSubmit = name.trim().length > 0 && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await addChild(name.trim(), avatar);
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow gap-[22px]" keyboardShouldPersistTaps="handled">
          <SetupHeader step={2} />
          <View className="gap-2">
            <Txt variant="title">Wie gaat er lopen?</Txt>
            <Txt color={colors.muted}>
              {state.parentName ? `Welkom, ${state.parentName}! ` : ''}Maak een profiel voor je kind. Meer kinderen toevoegen kan later in de ouderomgeving.
            </Txt>
          </View>

          <Field
            label="Naam van je kind"
            value={name}
            onChangeText={setName}
            placeholder="Bijvoorbeeld Mila"
            autoCapitalize="words"
            returnKeyType="done"
          />
          <View className="gap-3">
            <Txt variant="label">Kies een figuurtje</Txt>
            <View className="flex-row gap-4" accessibilityRole="radiogroup">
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
          </View>
          {error && (
            <Txt color="#B3261E" accessibilityRole="alert">
              {error}
            </Txt>
          )}

          <View className="mt-auto">
            <Button label={busy ? 'Bezig met toevoegen…' : 'Verder'} onPress={submit} disabled={!canSubmit} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
