import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Icon } from '@/components/Icon';
import { Avatar, Button, CircleButton, Footprints, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { stories } from '@/data/stories';
import { useNewStory } from '@/hooks/useNewStory';
import { useReader } from '@/hooks/useReader';
import { isUnlocked, progressFor, todayKey, useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { colors } from '@/theme';

// Posities op de kaart, in een raster van 350 x 570.
const SPOTS = [
  { x: 110, y: 85, size: 130 },
  { x: 245, y: 255, size: 130 },
  { x: 105, y: 440, size: 130 },
];
const PATH = 'M110 85 C110 170 245 160 245 255 C245 350 105 330 105 440';

export default function Avonturenpad() {
  const id = useChildId();
  const { getChild, setActiveStory, restartStory } = useApp();
  const { read } = useReader();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const child = getChild(id);
  useNewStory(child);
  if (!child) return null;

  const today = child.days[todayKey()] ?? 0;
  const feet = Math.min(5, Math.floor((today / child.settings.dailyGoal) * 5));
  const sx = box.w / 350;
  const sy = box.h / 570;

  const choose = (storyId: string) => {
    const p = progressFor(child, storyId);
    if (p.done) restartStory(child.id, storyId);
    else setActiveStory(child.id, storyId);
    read(stories.find((s) => s.id === storyId)!.title);
  };

  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ander kind kiezen" onPress={() => router.dismissTo('/kind')}>
          <Avatar avatar={child.avatar} size={56} border={colors.card} />
        </Pressable>
        <Footprints filled={feet} />
        <CircleButton
          icon="speaker"
          label="Voorlezen"
          onPress={() =>
            read(
              `Hoi ${child.name}! Je hebt vandaag ${today} stapjes gezet. Kies een verhaal, en tik op Ga lopen.`,
            )
          }
        />
      </View>

      <View style={{ flex: 1 }} onLayout={onLayout}>
        {box.w > 0 && (
          <>
            <Svg width={box.w} height={box.h} viewBox="0 0 350 570" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
              <Path d={PATH} stroke={colors.dash} strokeWidth={10} strokeLinecap="round" strokeDasharray="2 18" fill="none" />
            </Svg>
            {stories.map((story, i) => {
              const spot = SPOTS[i % SPOTS.length];
              const size = Math.min(spot.size * sx, spot.size * sy * 1.2);
              const unlocked = isUnlocked(child, story);
              const p = progressFor(child, story.id);
              const active = child.activeStoryId === story.id;
              const left = spot.x * sx - size / 2;
              const top = spot.y * sy - size / 2;
              return (
                <Pressable
                  key={story.id}
                  disabled={!unlocked}
                  accessibilityRole="button"
                  accessibilityLabel={unlocked ? story.title : `${story.title}, op slot`}
                  onPress={() => choose(story.id)}
                  style={{ position: 'absolute', left, top, width: size, height: size }}
                >
                  <Image
                    source={images[story.cover]}
                    style={{
                      width: size,
                      height: size,
                      borderRadius: size / 2,
                      borderWidth: active ? 6 : 5,
                      borderColor: active ? colors.orange : colors.card,
                    }}
                    contentFit="cover"
                  />
                  {!unlocked && <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: 'rgba(251,244,232,0.55)' }]} />}
                  {active && unlocked && (
                    <View style={{ position: 'absolute', left: -12, bottom: -4 }}>
                      <Avatar avatar={child.avatar} size={52} border={colors.cream} />
                    </View>
                  )}
                  <View style={[styles.badge, { backgroundColor: p.done ? colors.green : colors.card }]}>
                    {p.done ? (
                      <Icon name="check" size={20} color={colors.white} />
                    ) : !unlocked ? (
                      <Icon name="lock" size={20} />
                    ) : (
                      <Txt variant="label" style={{ fontSize: 14 }}>
                        {p.chapter + 1}/{story.chapters.length}
                      </Txt>
                    )}
                  </View>
                  {!unlocked && (
                    <View style={styles.lockLabel}>
                      <Icon name="foot" size={16} color={colors.greenDark} />
                      <Txt variant="label" style={{ fontSize: 13, color: colors.greenDark }}>
                        nog {story.unlockAt - child.totalSteps}
                      </Txt>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </>
        )}
      </View>

      <Button
        size="lg"
        icon="feet"
        label="Ga lopen"
        onPress={() => {
          const active = progressFor(child, child.activeStoryId);
          if (active.done) restartStory(child.id, child.activeStoryId);
          router.push({ pathname: '/kind/[id]/lopen', params: { id: child.id } });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    minWidth: 42,
    height: 42,
    paddingHorizontal: 6,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.cream,
  },
  lockLabel: {
    position: 'absolute',
    top: -14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: colors.greenSoft,
  },
});
