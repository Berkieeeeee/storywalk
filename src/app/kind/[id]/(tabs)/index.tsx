import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { PillButton, ProgressBar, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { longDate } from '@/data/datum';
import { images } from '@/data/images';
import { chapterStart, clock, stories, storySeconds } from '@/data/stories';
import { useNewStory } from '@/hooks/useNewStory';
import { nextLocked, progressFor, todayKey, useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { plank } from '@/theme';

export default function Vandaag() {
  const id = useChildId();
  const { getChild, restartStory } = useApp();
  const child = getChild(id);
  useNewStory(child);
  if (!child) return null;

  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const next = nextLocked(child);
  const message = next
    ? `Nog ${next.unlockAt - child.totalSteps} naar een verhaal`
    : today >= goal
      ? 'Dagdoel gehaald, goed gedaan!'
      : `Nog ${goal - today} tot je dagdoel`;

  const story = stories.find((s) => s.id === child.activeStoryId) ?? stories[0];
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);

  const listen = () => {
    if (p.done) restartStory(child.id, story.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-[22px] px-6 pt-3.5 pb-[22px]">
        <View className="flex-row items-center justify-between">
          <View className="flex-1 gap-[3px]">
            <T size={14}>{longDate().toUpperCase()}</T>
            <T size={30} weight="extra" color={plank.title}>
              Hoi, {child.name}!
            </T>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ander kind kiezen"
            onPress={() => router.dismissTo('/kind')}
            className="h-[52px] w-[52px] items-center justify-center rounded-full bg-plank-peach"
          >
            <Avatar avatar={child.avatar} size={46} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Jouw stapjes vandaag: ${today} van ${goal}. ${message}. Naar het avonturenpad`}
          onPress={() => router.push({ pathname: '/kind/[id]/pad', params: { id: child.id } })}
          className="gap-4 rounded-[32px] bg-plank-card p-[22px] active:opacity-90"
        >
          <View className="flex-row items-center justify-between">
            <T size={18} weight="extra" color={plank.accent}>
              Jouw stapjes vandaag
            </T>
            <Glyph name="footprints-25" />
          </View>
          <View className="flex-row items-baseline gap-2.5">
            <T size={50} weight="black" color={plank.accent} leading={1.1}>
              {today}
            </T>
            <T size={20} weight="bold" color={plank.accent}>
              / {goal} stappen
            </T>
          </View>
          <ProgressBar value={today / goal} height={14} />
          <View className="flex-row items-center gap-2">
            <T size={17} weight="extra" color={plank.title} className="flex-1">
              {message}
            </T>
            <Glyph name="chevron-right-20" />
          </View>
        </Pressable>

        <View className="gap-[13px]">
          <View className="flex-row items-center gap-2">
            <Glyph name="headphones-20" />
            <T size={21} weight="extra" color={plank.title}>
              Jouw luisterverhaal
            </T>
          </View>
          <View className="gap-4 rounded-3xl border border-plank-line bg-plank-cardSoft p-4">
            <View className="flex-row items-center gap-4">
              <Image source={images[story.cover]} className="h-[126px] w-[105px] rounded-[14px]" contentFit="cover" />
              <View className="flex-1 gap-[9px]">
                <T size={21} weight="extra" color={plank.title}>
                  {story.title}
                </T>
                <T size={13}>
                  Hoofdstuk {p.done ? story.chapters.length : p.chapter + 1} van {story.chapters.length}
                </T>
                <ProgressBar value={position / total} height={7} />
                <T size={13}>{p.done ? 'Uitgeluisterd' : `${clock(position)} van ${clock(total)} geluisterd`}</T>
              </View>
            </View>
            <PillButton
              label={p.done ? 'Opnieuw luisteren' : position > 0 ? 'Luister verder' : 'Begin met luisteren'}
              icon="play-24"
              onPress={listen}
            />
          </View>
        </View>

        {next && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate({ pathname: '/kind/[id]/verhalen', params: { id: child.id } })}
            className="flex-row items-center gap-3 rounded-3xl bg-plank-peach p-4 active:opacity-[0.85]"
          >
            <View className="flex-1 gap-0.5">
              <T size={16} weight="extra" color={plank.title}>
                Straks: {next.title}
              </T>
              <T size={13} color={plank.textSoft}>
                Een nieuw avontuur bij {next.unlockAt} stappen
              </T>
            </View>
            <Glyph name="chevron-right-20" />
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
