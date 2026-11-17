import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { G, Path } from 'react-native-svg';
import { Image } from '@/components/NativeWindImage';
import { Svg } from '@/components/NativeWindSvg';
import { Button, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { stories } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { kindportaal, useApp } from '@/state/AppState';
import { colors } from '@/theme';

export default function Beloning() {
  const { id, story: storyId } = useLocalSearchParams<{ id: string; story: string }>();
  const { getChild } = useApp();
  const { read } = useReader();
  const child = getChild(id);
  // Naar het kindportaal, ook als een ouder het verhaal vanuit de ouderomgeving startte: die is
  // bij het starten op slot gegaan (zie src/app/_layout.tsx).
  const verder = () => router.dismissTo(kindportaal(id));
  const story = stories.find((s) => s.id === storyId);

  useEffect(() => {
    if (story) read(`Goed gedaan! Je hebt ${story.title} uitgelopen. Er zit een nieuwe sticker in je stickerboek.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!child || !story) return <Redirect href="/kind" />;

  const slots = Array.from({ length: Math.max(6, stories.length) });

  return (
    <Screen className="items-center gap-5">
      <Txt variant="title" className="mt-4 text-[38px] leading-[44px]">
        Goed gedaan!
      </Txt>

      <View className="h-[220px] w-[220px] items-center justify-center">
        <Svg width={220} height={220} viewBox="0 0 220 220" className="absolute inset-0">
          <G fill={colors.gold}>
            <Path d="M110 0 L118 30 L102 30Z" />
            <Path d="M110 220 L102 190 L118 190Z" />
            <Path d="M0 110 L30 102 L30 118Z" />
            <Path d="M220 110 L190 118 L190 102Z" />
            <Path d="M32 32 L56 50 L50 56Z" />
            <Path d="M188 188 L164 170 L170 164Z" />
            <Path d="M188 32 L170 56 L164 50Z" />
            <Path d="M32 188 L50 164 L56 170Z" />
          </G>
        </Svg>
        <Image source={images[story.sticker]} className="h-40 w-40 rounded-full border-[6px] border-gold" contentFit="cover" />
      </View>

      <View className="items-center gap-1">
        <Txt variant="h3">{story.title} is uit!</Txt>
        <Txt variant="small">De sticker zit in je stickerboek.</Txt>
      </View>

      <View className="flex-row flex-wrap justify-center gap-3">
        {slots.map((_, i) => {
          const s = stories.find((st) => st.id === child.stickers[i]);
          return s ? (
            <Image
              key={i}
              source={images[s.sticker]}
              className={`h-24 w-24 rounded-3xl ${s.id === story.id ? 'border-4 border-gold' : ''}`}
              contentFit="cover"
            />
          ) : (
            <View key={i} className="h-24 w-24 rounded-3xl border-[3px] border-dashed border-dash" />
          );
        })}
      </View>

      <View className="mt-auto self-stretch">
        <Button size="lg" icon="play" label="Verder" onPress={verder} />
      </View>
    </Screen>
  );
}
