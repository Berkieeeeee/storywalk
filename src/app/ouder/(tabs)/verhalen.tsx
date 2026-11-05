import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { chapterStart, clock, minutes, stories, Story, storySeconds } from '@/data/stories';
import { Child, isUnlocked, progressFor, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

type Filter = 'alle' | 'open';

export default function Verhalenplank() {
  const { child } = useParentChild();
  const [filter, setFilter] = useState<Filter>('alle');

  if (!child) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 14, gap: 13 }}>
          <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />
          <NoChild />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const open = stories.filter((s) => isUnlocked(child, s));
  const locked = stories.filter((s) => !isUnlocked(child, s)).sort((a, b) => a.unlockAt - b.unlockAt);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 14, paddingBottom: 20, gap: 13 }}>
        <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />

        <View role="tablist" style={{ flexDirection: 'row', gap: 4, padding: 5, borderRadius: 100, backgroundColor: plank.card }}>
          <FilterButton label="Alle verhalen" selected={filter === 'alle'} onPress={() => setFilter('alle')} />
          <FilterButton label={`Van ${child.name} · ${open.length}`} selected={filter === 'open'} onPress={() => setFilter('open')} />
        </View>

        {open.map((story) => (
          <OpenStory key={story.id} child={child} story={story} />
        ))}

        {filter === 'alle' && locked.length > 0 && (
          <>
            <T size={20} weight="extra" color={plank.title}>
              Om te ontdekken
            </T>
            {locked.map((story) => (
              <LockedStory key={story.id} child={child} story={story} />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function FilterButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      role="tab"
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flex: 1, height: 39, borderRadius: 100, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? plank.peach : plank.card }}
    >
      <T size={15} weight="extra" color={plank.accent}>
        {label}
      </T>
    </Pressable>
  );
}

function OpenStory({ child, story }: { child: Child; story: Story }) {
  const { setActiveStory, restartStory } = useApp();
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);
  const started = position > 0;

  const listen = () => {
    if (p.done) restartStory(child.id, story.id);
    else setActiveStory(child.id, story.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
  };

  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 24, backgroundColor: plank.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Image source={images[story.cover]} style={{ width: 100, height: 124, borderRadius: 14 }} contentFit="cover" />
        <View style={{ flex: 1, gap: 8, alignItems: 'flex-start' }}>
          <T size={20} weight="extra" color={plank.title}>
            {story.title}
          </T>
          <T size={13} color={plank.accent}>
            {minutes(total)} • van {child.name}
          </T>
          <PillButton label={p.done ? 'Opnieuw' : 'Luisteren'} icon="play-18" height={42} size={16} onPress={listen} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Glyph name="headphones-15" />
        <T size={13} color={plank.accent} style={{ flex: 1 }}>
          {p.done ? 'Uitgeluisterd, sticker verdiend' : started ? `Je bent bij ${clock(position)} van ${clock(total)}` : 'Nog niet begonnen'}
        </T>
      </View>
    </View>
  );
}

function LockedStory({ child, story }: { child: Child; story: Story }) {
  const toGo = story.unlockAt - child.totalSteps;
  return (
    <View
      accessible
      accessibilityLabel={`${story.title}, op slot. Gaat open bij ${story.unlockAt} stappen, nog ${toGo} stapjes.`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 14, borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft }}
    >
      <Image source={images[story.cover]} style={{ width: 100, height: 124, borderRadius: 14 }} contentFit="cover" />
      <View style={{ flex: 1, gap: 7 }}>
        <T size={20} weight="extra" color={plank.title}>
          {story.title}
        </T>
        <T size={13}>{minutes(storySeconds(story))} • luisterverhaal</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Glyph name="lock-15" />
          <T size={14} weight="extra" color={plank.accent}>
            {story.unlockAt} stappen
          </T>
        </View>
        <T size={14} color={plank.textSoft}>
          {toGo} stapjes te gaan
        </T>
      </View>
    </View>
  );
}
