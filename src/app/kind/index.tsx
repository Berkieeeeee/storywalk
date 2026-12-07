import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Glyph } from '@/components/Glyph';
import { Icon } from '@/components/Icon';
import { Avatar, Screen, Txt } from '@/components/ui';
import { useReader } from '@/hooks/useReader';
import { kindportaal, useApp } from '@/state/AppState';
import { colors } from '@/theme';

export default function KindKiezen() {
  const { state } = useApp();
  const { read } = useReader();

  return (
    <Screen className="gap-[26px]">
      <View className="mt-5 flex-row items-center gap-3.5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Lees de vraag voor"
          onPress={() => read('Wie gaat er lopen?')}
          className="h-16 w-16 items-center justify-center rounded-full border border-line bg-card active:opacity-80"
        >
          <Glyph name="volume-24" size={30} />
        </Pressable>
        <Txt variant="title" className="flex-1">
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
            onPress={() => router.push(kindportaal(c.id))}
            className={`flex-row items-center gap-[18px] rounded-[32px] border-[3px] bg-card p-[18px] ${i === 0 ? 'border-orange' : 'border-line'} active:opacity-[0.85]`}
          >
            <Avatar avatar={c.avatar} size={110} />
            <Txt variant="title" className="text-[34px] leading-10">
              {c.name}
            </Txt>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/ouder')}
        className="h-12 flex-row items-center gap-2 self-center px-[18px]"
      >
        <Icon name="lock" size={18} color={colors.muted} />
        <Txt variant="small" className="font-nunito-bold text-[15px]">
          Voor ouders
        </Txt>
      </Pressable>
    </Screen>
  );
}
