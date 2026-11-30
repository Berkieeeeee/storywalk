import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import type { AudiobookCatalogDTO } from '@/state/dto';
import { useApp } from '@/state/AppState';
import type { Child } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

type Filter = 'alle' | 'open';

export default function Verhalenplank() {
  const { child } = useParentChild();
  const { audiobooks, audiobooksError, audiobooksLoading, refreshAudiobooks } = useApp();
  const [filter, setFilter] = useState<Filter>('alle');
  const activeBook = audiobooks.find((book) => book.id === child?.activeStoryId);
  const visibleBooks = filter === 'open' ? (activeBook ? [activeBook] : []) : audiobooks;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-[13px] px-6 pt-3.5 pb-5">
        <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />

        <PillButton
          label="Audioboek uploaden"
          icon="plus-17"
          variant="secondary"
          height={46}
          size={15}
          className="border border-plank-line"
          onPress={() => router.push('../upload')}
        />

        {!child && <NoChild />}
        {audiobooksLoading && audiobooks.length === 0 && <T size={15}>De catalogus wordt geladen…</T>}
        {audiobooksError && (
          <T size={13} color="#B3261E" accessibilityRole="alert">
            {audiobooksError}
          </T>
        )}

        {child && audiobooks.length > 0 && (
          <>
            <View role="tablist" className="flex-row gap-1 rounded-full bg-plank-card p-[5px]">
              <FilterButton label="Alle luisterboeken" selected={filter === 'alle'} onPress={() => setFilter('alle')} />
              <FilterButton
                label={`Voor ${child.name} · ${activeBook ? 1 : 0}`}
                selected={filter === 'open'}
                onPress={() => setFilter('open')}
              />
            </View>
            {visibleBooks.map((book) => (
              <OpenAudiobook key={book.id} child={child} book={book} active={book.id === child.activeStoryId} />
            ))}
            {filter === 'open' && !activeBook && <T size={14}>Er is nog geen luisterboek geselecteerd voor {child.name}.</T>}
          </>
        )}

        {!audiobooksLoading && audiobooks.length === 0 && (
          <View className="items-center gap-3 rounded-3xl bg-plank-card p-5">
            <Glyph name="book-open-22" size={40} />
            <T size={16} weight="extra" color={plank.title} center>
              Er zijn nog geen luisterboeken in de catalogus
            </T>
            <PillButton label="Opnieuw proberen" variant="secondary" height={44} size={15} onPress={() => void refreshAudiobooks()} />
          </View>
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
      className={`h-[39px] flex-1 items-center justify-center rounded-full ${selected ? 'bg-plank-peach' : 'bg-plank-card'}`}
    >
      <T size={15} weight="extra" color={plank.accent}>
        {label}
      </T>
    </Pressable>
  );
}

function OpenAudiobook({ child, book, active }: { child: Child; book: AudiobookCatalogDTO; active: boolean }) {
  const { setActiveAudiobook } = useApp();
  const durationMinutes = Math.floor(book.durationSeconds / 60);
  const listen = () => {
    setActiveAudiobook(child.id, book.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id, bookId: book.id } });
  };

  return (
    <View className="gap-3 rounded-3xl bg-plank-card p-3.5">
      <View className="flex-row items-center gap-4">
        {book.coverImagePath?.startsWith('http') ? (
          <Image source={{ uri: book.coverImagePath }} className="h-[124px] w-[100px] rounded-[14px]" contentFit="cover" />
        ) : (
          <View className="h-[124px] w-[100px] items-center justify-center rounded-[14px] bg-plank-peach">
            <Glyph name="book-open-22" size={34} />
          </View>
        )}
        <View className="flex-1 items-start gap-2">
          <T size={20} weight="extra" color={plank.title}>
            {book.title}
          </T>
          <T size={13} color={plank.accent}>
            {durationMinutes} min • van {child.name}
          </T>
          <PillButton label={active ? 'Luister verder' : 'Luisteren'} icon="play-18" height={42} size={16} onPress={listen} />
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Glyph name="headphones-15" />
        <T size={13} color={plank.accent} className="flex-1">
          {active ? 'Geselecteerd luisterboek' : `Compleet luisterboek · ${durationMinutes} min`}
        </T>
      </View>
    </View>
  );
}
