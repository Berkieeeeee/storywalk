import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, ProgressBar, T } from '@/components/plank';
import { longDate } from '@/data/datum';
import { clock } from '@/data/tijd';
import { getPlaybackPosition } from '@/db/audiobookStore';
import { todayKey, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

export default function Vandaag() {
  const { child } = useParentChild();
  const { state, setActiveAudiobook } = useApp();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-[22px] px-6 pt-3.5 pb-[22px]">
        <ChildHeader overline={longDate().toUpperCase()} title={`Hoi, ${state.parentName ?? 'ouder'}!`} />
        {child ? <Today childId={child.id} onSelectBook={setActiveAudiobook} /> : <NoChild />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Today({ childId, onSelectBook }: { childId: string; onSelectBook: (childId: string, bookId: string) => void }) {
  const { getChild, audiobooks } = useApp();
  const db = useSQLiteContext();
  const child = getChild(childId)!;
  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const book = audiobooks.find((item) => item.id === child.activeStoryId) ?? audiobooks[0];
  const [position, setPosition] = useState(0);

  useEffect(() => {
    let active = true;
    setPosition(0);
    if (!book) return;
    getPlaybackPosition(db, child.id, book.id)
      .then((saved) => {
        if (active) setPosition(saved?.position_seconds ?? 0);
      })
      .catch((error: unknown) => console.warn('Luisterpositie ophalen mislukt:', error));
    return () => {
      active = false;
    };
  }, [book?.id, child.id, db]);

  const listen = () => {
    if (!book) {
      router.navigate('/ouder/verhalen');
      return;
    }
    onSelectBook(child.id, book.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id, bookId: book.id } });
  };
  const duration = book?.durationSeconds ?? 0;
  const elapsed = Math.min(duration, position);
  const progress = duration > 0 ? elapsed / duration : 0;

  return (
    <>
      <View className="gap-4 rounded-[32px] bg-plank-card p-[22px]">
        <View className="flex-row items-center justify-between">
          <T size={18} weight="extra" color={plank.accent}>
            Stapjes van {child.name} vandaag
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
        <ProgressBar value={goal > 0 ? today / goal : 0} height={14} />
        <T size={17} weight="extra" color={plank.title}>
          {today >= goal ? 'Dagdoel gehaald!' : `Nog ${goal - today} tot het dagdoel`}
        </T>
      </View>

      <View className="gap-[13px]">
        <View className="flex-row items-center gap-2">
          <Glyph name="headphones-20" />
          <T size={21} weight="extra" color={plank.title}>
            Luisterboek van {child.name}
          </T>
        </View>
        <View className="gap-4 rounded-3xl border border-plank-line bg-plank-cardSoft p-4">
          {book ? (
            <>
              <View className="flex-row items-center gap-4">
                {book.coverImagePath?.startsWith('http') ? (
                  <Image source={{ uri: book.coverImagePath }} className="h-[126px] w-[105px] rounded-[14px]" contentFit="cover" />
                ) : (
                  <View className="h-[126px] w-[105px] items-center justify-center rounded-[14px] bg-plank-peach">
                    <Glyph name="book-open-22" size={36} />
                  </View>
                )}
                <View className="flex-1 gap-[9px]">
                  <T size={21} weight="extra" color={plank.title}>
                    {book.title}
                  </T>
                  <T size={13}>Compleet luisterboek · {Math.floor(duration / 60)} min</T>
                  <ProgressBar value={progress} height={7} />
                  <T size={13}>{position > 0 ? `${clock(elapsed)} van ${clock(duration)} geluisterd` : 'Nog niet begonnen'}</T>
                </View>
              </View>
              <PillButton
                label={position > 0 ? 'Luister verder' : 'Begin met luisteren'}
                icon="play-24"
                onPress={listen}
              />
            </>
          ) : (
            <>
              <T size={15}>Er zijn nog geen luisterboeken in de catalogus.</T>
              <PillButton label="Catalogus bekijken" onPress={() => router.navigate('/ouder/verhalen')} />
            </>
          )}
        </View>
      </View>
    </>
  );
}
