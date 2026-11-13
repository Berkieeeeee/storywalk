import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Image } from '@/components/NativeWindImage';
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
    <Screen edges={['top']}>
      <View className="flex-row items-center gap-3.5">
        <CircleButton icon="speaker" label="Voorlezen" size={64} bg={colors.clay} color={colors.white} onPress={speak} />
        <Txt variant="title" className="flex-1">
          Mijn stickers
        </Txt>
      </View>

      <ScrollView contentContainerClassName="gap-4 pb-2">
        {next ? (
          <Card className="flex-row items-center gap-[18px]">
            <ProgressRing size={124} progress={piecesDone / next.chapters.length} track={colors.sand} fill={colors.green}>
              <Image source={images[next.sticker]} className="h-[92px] w-[92px] rounded-full opacity-[0.85]" contentFit="cover" />
            </ProgressRing>
            <View className="flex-1 gap-2">
              <Txt variant="h3">Volgende sticker</Txt>
              <View className="flex-row flex-wrap gap-1.5" accessibilityLabel={`${piecesDone} van de ${next.chapters.length} stukjes`}>
                {next.chapters.map((_, i) => (
                  <View key={i} className={`h-[22px] w-[22px] rounded-full ${i < piecesDone ? 'bg-green' : 'bg-sand'}`} />
                ))}
              </View>
              <Txt variant="small">Nog {piecesLeft} stukjes lopen</Txt>
            </View>
          </Card>
        ) : (
          <Card className="flex-row items-center gap-3.5">
            <Icon name="star" size={48} color={colors.gold} />
            <Txt variant="h3" className="flex-1">
              Je hebt alle stickers die nu open zijn!
            </Txt>
          </Card>
        )}

        <View className={`flex-row items-center gap-3 rounded-[28px] border border-line p-4 ${goalDone ? 'bg-greenSoft' : 'bg-card'}`}>
          <View className="flex-1 gap-2">
            <Txt variant="label">Vandaag</Txt>
            <Footprints filled={feet} />
          </View>
          <View className={`items-center ${goalDone ? '' : 'opacity-25'}`} accessibilityLabel={goalDone ? 'Dagdoel gehaald' : 'Dagdoel nog niet gehaald'}>
            <Icon name="star" size={52} color={colors.gold} />
          </View>
        </View>

        <Txt variant="h3">Stickerboek</Txt>
        <View className="flex-row flex-wrap justify-between gap-3.5">
          {stories.map((s) => {
            const has = child.stickers.includes(s.id);
            const open = isUnlocked(child, s);
            return (
              <View key={s.id} className="w-[100px] items-center gap-1.5" accessible accessibilityLabel={`${s.title}: ${has ? 'sticker verdiend' : open ? 'nog te verdienen' : 'op slot'}`}>
                <View className="h-[100px] w-[100px]">
                  <Image
                    source={images[s.sticker]}
                    className={`h-[100px] w-[100px] rounded-full ${has ? 'border-[5px] border-gold' : 'border-[3px] border-dashed border-dash opacity-30'}`}
                    contentFit="cover"
                  />
                  <View className={`absolute -right-0.5 -bottom-0.5 h-9 w-9 items-center justify-center rounded-full border-[3px] border-cream ${has ? 'bg-green' : 'bg-card'}`}>
                    {has ? <Icon name="check" size={18} color={colors.white} /> : open ? <Icon name="foot" size={18} color={colors.greenDark} /> : <Icon name="lock" size={18} />}
                  </View>
                </View>
                <Text className="text-center font-nunito-semi text-[13px] leading-[18px] text-ink">{s.title}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}
