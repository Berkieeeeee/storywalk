import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, ProgressBar, T } from '@/components/plank';
import { longDate } from '@/data/datum';
import { images } from '@/data/images';
import { chapterStart, clock, stories, storySeconds } from '@/data/stories';
import { nextLocked, progressFor, todayKey, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

export default function Vandaag() {
  const { state, restartStory } = useApp();
  const { child } = useParentChild();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 14, paddingBottom: 22, gap: 22 }}>
        <ChildHeader overline={longDate().toUpperCase()} title={`Hoi, ${state.parentName ?? 'ouder'}!`} />
        {child ? <Today key={child.id} childId={child.id} onRestart={restartStory} /> : <NoChild />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Today({ childId, onRestart }: { childId: string; onRestart: (id: string, storyId: string) => void }) {
  const { getChild } = useApp();
  const child = getChild(childId)!;

  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const next = nextLocked(child);
  const message = next
    ? `Nog ${next.unlockAt - child.totalSteps} naar een nieuw verhaal`
    : today >= goal
      ? 'Dagdoel gehaald!'
      : `Nog ${goal - today} tot het dagdoel`;

  const story = stories.find((s) => s.id === child.activeStoryId) ?? stories[0];
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);

  const listen = () => {
    if (p.done) onRestart(child.id, story.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
  };

  return (
    <>
      <View style={{ gap: 16, padding: 22, borderRadius: 32, backgroundColor: plank.card }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size={18} weight="extra" color={plank.accent}>
            Stapjes van {child.name} vandaag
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
        <T size={17} weight="extra" color={plank.title}>
          {message}
        </T>
      </View>

      <View style={{ gap: 13 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Glyph name="headphones-20" />
          <T size={21} weight="extra" color={plank.title}>
            Luisterverhaal van {child.name}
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
          onPress={() => router.navigate('/ouder/verhalen')}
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
    </>
  );
}
