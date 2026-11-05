import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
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
    <SafeAreaView style={{ flex: 1, backgroundColor: plank.card }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', gap: 22, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 100, backgroundColor: plank.cardSoft }}>
          <Glyph name="footprints-21" />
          <T size={16} weight="extra" color={plank.accent}>
            {story.unlockAt} stapjes gezet
          </T>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 8 }}>
          <T size={34} weight="extra" color={plank.title} center>
            Hoera, een{'\n'}nieuw verhaal!
          </T>
          <T size={16} color={plank.accent} center>
            Wat fijn, {child.name}. {story.title} is nu van jou.
          </T>
        </View>

        <View style={{ alignItems: 'center', gap: 15 }}>
          <Image source={images[story.cover]} style={{ width: 234, height: 254, borderRadius: 14 }} contentFit="cover" accessibilityLabel={story.title} />
          <View style={{ gap: 4 }}>
            <T size={27} weight="extra" color={plank.title} center>
              {story.title}
            </T>
            <T size={14} color={plank.accent} center>
              {minutes(storySeconds(story))} · {story.chapters.length} hoofdstukken
            </T>
          </View>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 15 }}>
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
            style={{ paddingVertical: 6 }}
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
