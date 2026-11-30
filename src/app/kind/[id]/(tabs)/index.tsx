import { router } from 'expo-router';
import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import { Path } from 'react-native-svg';
import { Icon } from '@/components/Icon';
import { Image } from '@/components/NativeWindImage';
import { Svg } from '@/components/NativeWindSvg';
import { Avatar, Button, CircleButton, Footprints, Screen } from '@/components/ui';
import { Glyph } from '@/components/Glyph';
import { useReader } from '@/hooks/useReader';
import { todayKey, useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { colors } from '@/theme';

const MAP_WIDTH = 350;

export default function Avonturenpad() {
  const id = useChildId();
  const { getChild, audiobooks, setActiveAudiobook } = useApp();
  const { read } = useReader();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const child = getChild(id);
  if (!child) return null;

  const books = audiobooks;
  const mapHeight = Math.max(570, 170 + Math.max(0, books.length - 1) * 145);
  const spots = books.map((_, i) => ({
    x: i % 2 === 0 ? 110 : 245,
    y: books.length < 2 ? mapHeight / 2 : 85 + (i * (mapHeight - 170)) / (books.length - 1),
    size: 130,
  }));
  const path = spots.map((spot, i) => `${i === 0 ? 'M' : 'L'}${spot.x} ${spot.y}`).join(' ');
  const today = child.days[todayKey()] ?? 0;
  const feet = Math.min(5, Math.floor((today / child.settings.dailyGoal) * 5));
  const activeBook = books.find((book) => book.id === child.activeStoryId) ?? books[0];
  const sx = box.w / MAP_WIDTH;
  const sy = box.h / mapHeight;

  const choose = (bookId: string) => setActiveAudiobook(child.id, bookId);
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  return (
    <Screen edges={['top']}>
      <View className="flex-row items-center justify-between">
        <Pressable accessibilityRole="button" accessibilityLabel="Ander kind kiezen" onPress={() => router.dismissTo('/kind')}>
          <Avatar avatar={child.avatar} size={56} border={colors.card} />
        </Pressable>
        <Footprints filled={feet} />
        <CircleButton
          icon="speaker"
          label="Voorlezen"
          onPress={() =>
            read(
              books.length
                ? `Hoi ${child.name}! Kies een luisterboek en tik op Luister verder.`
                : `Hoi ${child.name}! Er staan nog geen luisterboeken klaar.`,
            )
          }
        />
      </View>

      <View className="flex-1" onLayout={onLayout}>
        {box.w > 0 && (
          <>
            <Svg width={box.w} height={box.h} viewBox={`0 0 ${MAP_WIDTH} ${mapHeight}`} preserveAspectRatio="none" className="absolute inset-0">
              <Path d={path} stroke={colors.dash} strokeWidth={10} strokeLinecap="round" strokeDasharray="2 18" fill="none" />
            </Svg>
            {books.map((book, i) => {
              const spot = spots[i];
              const size = Math.min(spot.size * sx, spot.size * sy * 1.2);
              const selected = activeBook?.id === book.id;
              const left = spot.x * sx - size / 2;
              const top = spot.y * sy - size / 2;
              return (
                <Pressable
                  key={book.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${book.title}${selected ? ', geselecteerd' : ''}`}
                  onPress={() => choose(book.id)}
                  className="absolute"
                  style={{ left, top, width: size, height: size }}
                >
                  {book.coverImagePath?.startsWith('http') ? (
                    <Image
                      source={{ uri: book.coverImagePath }}
                      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: selected ? 6 : 5, borderColor: selected ? colors.orange : colors.card }}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      className="items-center justify-center rounded-full bg-[#F5DCC3]"
                      style={{ width: size, height: size, borderWidth: selected ? 6 : 5, borderColor: selected ? colors.orange : colors.card }}
                    >
                      <Glyph name="book-open-22" size={size * 0.4} />
                    </View>
                  )}
                  {selected && (
                    <View className="absolute -left-3 -bottom-1">
                      <Avatar avatar={child.avatar} size={52} border={colors.cream} />
                    </View>
                  )}
                  <View className="absolute -right-0.5 -bottom-0.5 h-[42px] min-w-[42px] items-center justify-center rounded-full border-[3px] border-cream bg-card px-1.5">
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
          </>
        )}
      </View>

      <Button
        size="lg"
        icon="speaker"
        label={activeBook ? 'Luister verder' : 'Geen luisterboeken'}
        disabled={!activeBook}
        onPress={() => {
          if (!activeBook) return;
          choose(activeBook.id);
          router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id, bookId: activeBook.id } });
        }}
      />
    </Screen>
  );
}
