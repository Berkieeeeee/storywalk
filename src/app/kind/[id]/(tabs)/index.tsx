import { router } from 'expo-router';
import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import { Path } from 'react-native-svg';
import { AudiobookCover } from '@/components/AudiobookCover';
import { Glyph } from '@/components/Glyph';
import { Icon } from '@/components/Icon';
import { Svg } from '@/components/NativeWindSvg';
import { Avatar, Button, Footprints, Screen } from '@/components/ui';
import { useReader } from '@/hooks/useReader';
import { useAudiobookAccess } from '@/hooks/useAudiobookAccess';
import { todayKey, useApp } from '@/state/AppState';
import { getUnlockedAudiobookIds } from '@/state/audiobookUnlocks';
import { useChildId } from '@/state/ChildId';
import { colors } from '@/theme';

const MAP_WIDTH = 350;
const SPOT_SPACING = 185;

export default function Avonturenpad() {
  const id = useChildId();
  const { getChild, audiobooks, audiobooksLoading, setActiveAudiobook } = useApp();
  const { read } = useReader();
  const [mapBox, setMapBox] = useState({ width: 0, height: 0 });
  const child = getChild(id);
  const permissions = useAudiobookAccess(child?.id);
  if (!child) return null;

  const books =
    permissions.loading || permissions.error || audiobooksLoading
      ? []
      : audiobooks.filter((book) => !permissions.blockedIds.has(book.id));
  const completedIds = new Set(Object.entries(child.progress).filter(([, progress]) => progress.done).map(([bookId]) => bookId));
  const unlockedIds = getUnlockedAudiobookIds(audiobooks, permissions.blockedIds, completedIds);
  const mapHeight = books.length < 2 ? 570 : 170 + (books.length - 1) * SPOT_SPACING;
  const spots = books.map((_, i) => ({
    x: i % 2 === 0 ? 110 : 245,
    y: books.length < 2 ? mapHeight / 2 : 85 + i * SPOT_SPACING,
    size: 130,
  }));
  const path = spots.map((spot, i) => `${i === 0 ? 'M' : 'L'}${spot.x} ${spot.y}`).join(' ');
  const today = child.days[todayKey()] ?? 0;
  const feet = Math.min(5, Math.floor((today / child.settings.dailyGoal) * 5));
  const activeBook =
    books.find((book) => book.id === child.activeStoryId && unlockedIds.has(book.id)) ??
    books.find((book) => unlockedIds.has(book.id));
  const mapWidth = Math.min(mapBox.width, MAP_WIDTH);
  const scale = mapWidth / MAP_WIDTH;
  const viewportHeight = mapBox.height;

  const choose = (bookId: string) => setActiveAudiobook(child.id, bookId);
  const onLayout = (e: LayoutChangeEvent) =>
    setMapBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });

  return (
    <Screen edges={['top']}>
      <View className="flex-row items-center justify-between">
        <Pressable accessibilityRole="button" accessibilityLabel="Ander kind kiezen" onPress={() => router.dismissTo('/kind')}>
          <Avatar avatar={child.avatar} size={56} border={colors.card} />
        </Pressable>
        <Footprints filled={feet} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Voorlezen"
          onPress={() =>
            read(
              books.length
                ? `Hoi ${child.name}! Kies een luisterboek en tik op Luister verder.`
                : audiobooks.length
                  ? `Hoi ${child.name}! Vraag een ouder om een luisterboek toe te staan.`
                  : `Hoi ${child.name}! Er staan nog geen luisterboeken klaar.`,
            )
          }
          className="h-14 w-14 items-center justify-center rounded-full border border-line bg-card active:opacity-80"
        >
          <Glyph name="volume-24" size={26} />
        </Pressable>
      </View>

      <View className="relative flex-1" onLayout={onLayout}>
        {mapBox.width > 0 && (
          <ScrollView
            className="absolute bottom-0 self-center"
            style={{ width: mapWidth, height: viewportHeight }}
            contentContainerStyle={{ paddingBottom: 80 }}
            showsVerticalScrollIndicator={false}
          >
            <View className="relative w-full" style={{ height: mapHeight * scale }}>
              <Svg
                width={mapWidth}
                height={mapHeight * scale}
                viewBox={`0 0 ${MAP_WIDTH} ${mapHeight}`}
                preserveAspectRatio="none"
                className="absolute inset-0"
              >
                <Path d={path} stroke={colors.dash} strokeWidth={10} strokeLinecap="round" strokeDasharray="2 18" fill="none" />
              </Svg>
              {books.map((book, i) => {
                const spot = spots[i];
                const size = spot.size * scale;
                const unlocked = unlockedIds.has(book.id);
                const selected = activeBook?.id === book.id;
                const left = spot.x * scale - size / 2;
                const top = spot.y * scale - size / 2;
                const coverStyle = {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderWidth: selected ? 6 : 5,
                  borderColor: selected ? colors.orange : colors.card,
                  opacity: unlocked ? 1 : 0.4,
                };
                return (
                  <Pressable
                    key={book.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${book.title}${unlocked ? '' : ', nog vergrendeld'}${selected ? ', geselecteerd' : ''}`}
                    onPress={() => choose(book.id)}
                    disabled={!unlocked}
                    className="absolute"
                    style={{ left, top, width: size, height: size }}
                  >
                    <AudiobookCover
                      book={book}
                      className="rounded-full"
                      placeholderClassName="bg-[#F5DCC3]"
                      style={coverStyle}
                      imageStyle={coverStyle}
                      iconSize={size * 0.4}
                    />
                    {selected && (
                      <View className="absolute -left-3 -bottom-1">
                        <Avatar avatar={child.avatar} size={52} border={colors.cream} />
                      </View>
                    )}
                    <View
                      className="absolute -right-0.5 -bottom-0.5 h-[42px] min-w-[42px] items-center justify-center rounded-full border-[3px] border-cream bg-card px-1.5"
                      style={{ opacity: unlocked ? 1 : 0.4 }}
                    >
                      <Icon name="play" size={18} />
                    </View>
                  </Pressable>
                );
              })}
              {books.length === 0 && (
                <View className="absolute inset-0 items-center justify-center">
                  <View className="rounded-3xl bg-card px-5 py-4">
                    <Glyph name="book-open-22" size={38} />
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        )}
        <View className="absolute bottom-0 left-0 right-0" style={{ zIndex: 1 }}>
          <Button
            size="lg"
            icon="speaker"
            label={
              permissions.loading || audiobooksLoading
                ? 'Boeken laden…'
                : permissions.error
                  ? 'Boeken niet beschikbaar'
                  : activeBook
                    ? 'Luister verder'
                    : audiobooks.length
                      ? 'Vraag een ouder'
                      : 'Geen luisterboeken'
            }
            disabled={!activeBook || permissions.loading || audiobooksLoading || !!permissions.error}
            onPress={() => {
              if (!activeBook) return;
              choose(activeBook.id);
              router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id, bookId: activeBook.id } });
            }}
          />
        </View>
      </View>
    </Screen>
  );
}
