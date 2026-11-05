import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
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
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 14, paddingBottom: 22, gap: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: 3, flex: 1 }}>
            <T size={14}>{longDate().toUpperCase()}</T>
            <T size={30} weight="extra" color={plank.title}>
              Hoi, {child.name}!
            </T>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ander kind kiezen"
            onPress={() => router.dismissTo('/kind')}
            style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: plank.peach, alignItems: 'center', justifyContent: 'center' }}
          >
            <Avatar avatar={child.avatar} size={46} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Jouw stapjes vandaag: ${today} van ${goal}. ${message}. Naar het avonturenpad`}
          onPress={() => router.push({ pathname: '/kind/[id]/pad', params: { id: child.id } })}
          style={({ pressed }) => ({ gap: 16, padding: 22, borderRadius: 32, backgroundColor: plank.card, opacity: pressed ? 0.9 : 1 })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T size={18} weight="extra" color={plank.accent}>
              Jouw stapjes vandaag
            </T>
            <Glyph name="footprints-25" />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <T size={50} weight="black" color={plank.accent} leading={1.1}>
              {today}
            </T>
            <T size={20} weight="bold" color={plank.accent}>
              / {goal} stappen
            </T>
          </View>
          <ProgressBar value={today / goal} height={14} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={17} weight="extra" color={plank.title} style={{ flex: 1 }}>
              {message}
            </T>
            <Glyph name="chevron-right-20" />
          </View>
        </Pressable>

        <View style={{ gap: 13 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Glyph name="headphones-20" />
            <T size={21} weight="extra" color={plank.title}>
              Jouw luisterverhaal
            </T>
          </View>
          <View style={{ gap: 16, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <Image source={images[story.cover]} style={{ width: 105, height: 126, borderRadius: 14 }} contentFit="cover" />
              <View style={{ flex: 1, gap: 9 }}>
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
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 16,
              borderRadius: 24,
              backgroundColor: plank.peach,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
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
