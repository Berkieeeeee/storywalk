import { Image } from 'expo-image';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Card, CircleButton, Footprints, ProgressRing, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { stories } from '@/data/stories';
import { useNewStory } from '@/hooks/useNewStory';
import { useReader } from '@/hooks/useReader';
import { isUnlocked, progressFor, todayKey, useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { colors } from '@/theme';

export default function Stickerboek() {
  const id = useChildId();
  const { getChild } = useApp();
  const { read } = useReader();
  const child = getChild(id);
  useNewStory(child);
  if (!child) return null;

  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const goalDone = today >= goal;
  const feet = Math.min(5, Math.floor((today / goal) * 5));
  const earned = child.stickers.length;

  // De volgende sticker hoort bij het verhaal waar het kind nu mee bezig is,
  // of anders bij het eerste open verhaal dat nog geen sticker heeft opgeleverd.
  const active = stories.find((s) => s.id === child.activeStoryId);
  const next =
    active && !child.stickers.includes(active.id) ? active : stories.find((s) => isUnlocked(child, s) && !child.stickers.includes(s.id));
  const nextProgress = next ? progressFor(child, next.id) : undefined;
  const piecesDone = nextProgress ? nextProgress.chapter : 0;
  const piecesLeft = next ? next.chapters.length - piecesDone : 0;

  const speak = () =>
    read(
      [
        `Je hebt ${earned} ${earned === 1 ? 'sticker' : 'stickers'}.`,
        next ? `Loop nog ${piecesLeft} stukjes voor de sticker van ${next.title}.` : 'Je hebt alle stickers die nu open zijn!',
        goalDone ? 'En je hebt vandaag je dagdoel gehaald. Goed gedaan!' : '',
      ].join(' '),
    );

  return (
    <Screen edges={['top']} style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <CircleButton icon="speaker" label="Voorlezen" size={64} bg={colors.clay} color={colors.white} onPress={speak} />
        <Txt variant="title" style={{ flex: 1 }}>
          Mijn stickers
        </Txt>
      </View>

      <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 8 }}>
        {next ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            <ProgressRing size={124} progress={piecesDone / next.chapters.length} track={colors.sand} fill={colors.green}>
              <Image source={images[next.sticker]} style={{ width: 92, height: 92, borderRadius: 46, opacity: 0.85 }} contentFit="cover" />
            </ProgressRing>
            <View style={{ flex: 1, gap: 8 }}>
              <Txt variant="h3">Volgende sticker</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityLabel={`${piecesDone} van de ${next.chapters.length} stukjes`}>
                {next.chapters.map((_, i) => (
                  <View key={i} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i < piecesDone ? colors.green : colors.sand }} />
                ))}
              </View>
              <Txt variant="small">Nog {piecesLeft} stukjes lopen</Txt>
            </View>
          </Card>
        ) : (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Icon name="star" size={48} color={colors.gold} />
            <Txt variant="h3" style={{ flex: 1 }}>
              Je hebt alle stickers die nu open zijn!
            </Txt>
          </Card>
        )}

        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: goalDone ? colors.greenSoft : colors.card }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Txt variant="label">Vandaag</Txt>
            <Footprints filled={feet} />
          </View>
          <View style={{ alignItems: 'center', opacity: goalDone ? 1 : 0.25 }} accessibilityLabel={goalDone ? 'Dagdoel gehaald' : 'Dagdoel nog niet gehaald'}>
            <Icon name="star" size={52} color={colors.gold} />
          </View>
        </Card>

        <Txt variant="h3">Stickerboek</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between' }}>
          {stories.map((s) => {
            const has = child.stickers.includes(s.id);
            const open = isUnlocked(child, s);
            return (
              <View key={s.id} style={{ width: 100, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${s.title}: ${has ? 'sticker verdiend' : open ? 'nog te verdienen' : 'op slot'}`}>
                <View style={{ width: 100, height: 100 }}>
                  <Image
                    source={images[s.sticker]}
                    style={[
                      styles.sticker,
                      has ? { borderColor: colors.gold, borderWidth: 5 } : { opacity: 0.3, borderColor: colors.dash, borderWidth: 3, borderStyle: 'dashed' },
                    ]}
                    contentFit="cover"
                  />
                  <View style={[styles.badge, { backgroundColor: has ? colors.green : colors.card }]}>
                    {has ? <Icon name="check" size={18} color={colors.white} /> : open ? <Icon name="foot" size={18} color={colors.greenDark} /> : <Icon name="lock" size={18} />}
                  </View>
                </View>
                <Txt variant="small" center style={{ color: colors.ink, fontSize: 13 }}>
                  {s.title}
                </Txt>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sticker: { width: 100, height: 100, borderRadius: 50 },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.cream,
  },
});
