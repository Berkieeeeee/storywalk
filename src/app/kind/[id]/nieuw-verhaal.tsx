import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { minutes, stories, storySeconds } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { useApp } from '@/state/AppState';
import { plank } from '@/theme';

export default function NieuwVerhaal() {
  const { id, story: storyId } = useLocalSearchParams<{ id: string; story: string }>();
  const { getChild, markUnlockSeen, setActiveStory } = useApp();
  const { read } = useReader();
  const child = getChild(id);
  const story = stories.find((s) => s.id === storyId);

  useEffect(() => {
    if (!child || !story) return;
    markUnlockSeen(child.id, story.id);
    read(`Hoera, een nieuw verhaal! ${story.title} is nu van jou.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!child || !story) return <Redirect href="/kind" />;

  return (
    <SafeAreaView className="flex-1 bg-plank-card">
      <ScrollView contentContainerClassName="flex-grow items-center gap-[22px] px-6 pt-4 pb-[18px]">
        <View className="flex-row items-center gap-2 rounded-full bg-plank-cardSoft px-[18px] py-[9px]">
          <Glyph name="footprints-21" />
          <T size={16} weight="extra" color={plank.accent}>
            {story.unlockAt} stapjes gezet
          </T>
        </View>

        <View className="self-stretch gap-2">
          <T size={34} weight="extra" color={plank.title} center>
            Hoera, een{'\n'}nieuw verhaal!
          </T>
          <T size={16} color={plank.accent} center>
            Wat fijn, {child.name}. {story.title} is nu van jou.
          </T>
        </View>

        <View className="items-center gap-[15px]">
          <Image source={images[story.cover]} className="h-[254px] w-[234px] rounded-[14px]" contentFit="cover" accessibilityLabel={story.title} />
          <View className="gap-1">
            <T size={27} weight="extra" color={plank.title} center>
              {story.title}
            </T>
            <T size={14} color={plank.accent} center>
              {minutes(storySeconds(story))} · {story.chapters.length} hoofdstukken
            </T>
          </View>
        </View>

        <View className="self-stretch gap-[15px]">
          <PillButton
            label="Luister naar het verhaal"
            icon="play-24"
            onPress={() => {
              setActiveStory(child.id, story.id);
              router.replace({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.dismissTo({ pathname: '/kind/[id]/verhalen', params: { id: child.id } })}
            className="py-1.5"
          >
            <T size={16} weight="extra" color={plank.title} center>
              Terug naar mijn verhalen
            </T>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
