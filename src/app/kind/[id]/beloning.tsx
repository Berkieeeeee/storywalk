import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { Button, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { stories } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { kindportaal, useApp } from '@/state/AppState';
import { colors } from '@/theme';

export default function Beloning() {
  const { id, story: storyId } = useLocalSearchParams<{ id: string; story: string }>();
  const { getChild, parentUnlocked } = useApp();
  const { read } = useReader();
  const child = getChild(id);
  // Een ouder kan een verhaal afmaken vanuit de luisterboekspeler; ga dan terug naar de ouderomgeving.
  const verder = () => router.dismissTo(parentUnlocked ? '/ouder' : kindportaal(id));
  const story = stories.find((s) => s.id === storyId);

  useEffect(() => {
    if (story) read(`Goed gedaan! Je hebt ${story.title} uitgelopen. Er zit een nieuwe sticker in je stickerboek.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!child || !story) return <Redirect href="/kind" />;

  const slots = Array.from({ length: Math.max(6, stories.length) });

  return (
    <Screen style={{ alignItems: 'center', gap: 20 }}>
      <Txt variant="title" style={{ marginTop: 16, fontSize: 38, lineHeight: 44 }}>
        Goed gedaan!
      </Txt>

      <View style={{ width: 220, height: 220, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={220} height={220} viewBox="0 0 220 220" style={{ position: 'absolute' }}>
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
        <Image source={images[story.sticker]} style={{ width: 160, height: 160, borderRadius: 80, borderWidth: 6, borderColor: colors.gold }} contentFit="cover" />
      </View>

      <View style={{ alignItems: 'center', gap: 4 }}>
        <Txt variant="h3">{story.title} is uit!</Txt>
        <Txt variant="small">De sticker zit in je stickerboek.</Txt>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
        {slots.map((_, i) => {
          const s = stories.find((st) => st.id === child.stickers[i]);
          return s ? (
            <Image
              key={i}
              source={images[s.sticker]}
              style={{ width: 96, height: 96, borderRadius: 24, borderWidth: s.id === story.id ? 4 : 0, borderColor: colors.gold }}
              contentFit="cover"
            />
          ) : (
            <View key={i} style={{ width: 96, height: 96, borderRadius: 24, borderWidth: 3, borderStyle: 'dashed', borderColor: colors.dash }} />
          );
        })}
      </View>

      <View style={{ marginTop: 'auto', alignSelf: 'stretch' }}>
        <Button size="lg" icon="play" label="Verder" onPress={verder} />
      </View>
    </Screen>
  );
}
