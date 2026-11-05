import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Avatar, CircleButton, Screen, Txt } from '@/components/ui';
import { useReader } from '@/hooks/useReader';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

export default function KindKiezen() {
  const { state } = useApp();
  const { read } = useReader();

  return (
    <Screen style={{ gap: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20 }}>
        <CircleButton icon="speaker" label="Lees de vraag voor" size={64} bg={colors.clay} color={colors.white} onPress={() => read('Wie gaat er lopen?')} />
        <Txt variant="title" style={{ flex: 1 }}>
          Wie gaat er lopen?
        </Txt>
      </View>

      <ScrollView contentContainerStyle={{ gap: 18 }}>
        {state.children.length === 0 && (
          <Txt color={colors.muted}>Er is nog geen kind toegevoegd. Vraag een ouder om dat in de ouderomgeving te doen.</Txt>
        )}
        {state.children.map((c, i) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={c.name}
            onPress={() => router.push({ pathname: '/kind/[id]/pad', params: { id: c.id } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 18,
              padding: 18,
              borderRadius: 32,
              backgroundColor: colors.card,
              borderWidth: 3,
              borderColor: i === 0 ? colors.orange : colors.line,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Avatar avatar={c.avatar} size={110} />
            <Txt variant="title" style={{ fontSize: 34, lineHeight: 40 }}>
              {c.name}
            </Txt>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/ouder/poort')}
        style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 18 }}
      >
        <Icon name="lock" size={18} color={colors.muted} />
        <Txt variant="small" style={{ fontFamily: 'Nunito_700Bold', fontSize: 15 }}>
          Voor ouders
        </Txt>
      </Pressable>
    </Screen>
  );
}
