import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { AudiobookCover } from '@/components/AudiobookCover';
import { Icon } from '@/components/Icon';
import { Image } from '@/components/NativeWindImage';
import { Card, CircleButton, Footprints, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { useAudiobookAccess } from '@/hooks/useAudiobookAccess';
import { useReader } from '@/hooks/useReader';
import { getUnlockedAudiobookIds } from '@/state/audiobookUnlocks';
import { todayKey, useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { colors } from '@/theme';

const isImageAssetKey = (key: string): key is keyof typeof images => key in images;

export default function Stickerboek() {
  const childId = useChildId();
  const { getChild, audiobooks, audiobooksLoading, audiobooksError, state } = useApp();
  const { read } = useReader();
  const child = getChild(childId);
  const permissions = useAudiobookAccess(child?.id);

  if (!child) return null;

  const completedIds = new Set(
    Object.entries(child.progress)
      .filter(([, progress]) => progress.done)
      .map(([bookId]) => bookId),
  );
  const earnedIds = new Set([...completedIds, ...child.stickers]);
  const unlockedIds = getUnlockedAudiobookIds(audiobooks, permissions.blockedIds, earnedIds);
  const rewardStickers = state.rewards.filter(
    (reward) => reward.rewardType === 'sticker' && child.unlockedRewards.includes(reward.id),
  );
  const earnedCount = audiobooks.filter((book) => earnedIds.has(book.id)).length + rewardStickers.length;
  const active = audiobooks.find((book) => book.id === child.activeStoryId && unlockedIds.has(book.id) && !earnedIds.has(book.id));
  const next =
    permissions.loading || permissions.error
      ? undefined
      : active ?? audiobooks.find((book) => unlockedIds.has(book.id) && !earnedIds.has(book.id));
  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const goalDone = goal > 0 && today >= goal;
  const feet = goal > 0 ? Math.min(5, Math.max(0, Math.floor((today / goal) * 5))) : 0;

  const speak = () =>
    read(
      [
        `Je hebt ${earnedCount} ${earnedCount === 1 ? 'sticker' : 'stickers'}.`,
        next ? `Luister het hele verhaal van ${next.title} voor de volgende sticker.` : 'Je hebt alle stickers die nu open zijn!',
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
        {permissions.loading || (audiobooksLoading && audiobooks.length === 0) ? (
          <Card>
            <Txt variant="h3">Je stickers worden geladen...</Txt>
          </Card>
        ) : permissions.error ? (
          <Card>
            <Txt variant="h3">Je stickers zijn nu niet beschikbaar.</Txt>
            <Txt variant="small">{permissions.error}</Txt>
          </Card>
        ) : audiobooksError && audiobooks.length === 0 ? (
          <Card>
            <Txt variant="h3">De luisterboeken konden niet worden geladen.</Txt>
            <Txt variant="small">{audiobooksError}</Txt>
          </Card>
        ) : next ? (
          <Card className="flex-row items-center gap-[18px]">
            <AudiobookCover
              book={next}
              className="h-[92px] w-[92px] rounded-full"
              placeholderClassName="rounded-full"
              style={{ width: 92, height: 92, borderRadius: 46 }}
              imageStyle={{ width: 92, height: 92, borderRadius: 46 }}
            />
            <View className="flex-1 gap-2">
              <Txt variant="h3">Volgende sticker</Txt>
              <Txt variant="small">Luister het hele verhaal van {next.title} om deze te verdienen.</Txt>
            </View>
          </Card>
        ) : audiobooks.length === 0 ? (
          <Card>
            <Txt variant="h3">Er staan nog geen luisterboeken klaar.</Txt>
          </Card>
        ) : unlockedIds.size === 0 ? (
          <Card>
            <Txt variant="h3">Vraag een ouder om een luisterboek open te zetten.</Txt>
          </Card>
        ) : (
          <Card className="flex-row items-center gap-3.5">
            <Icon name="star" size={48} color={colors.gold} />
            <Txt variant="h3" className="flex-1">
              Je hebt alle stickers die nu open zijn!
            </Txt>
          </Card>
        )}

        {audiobooksError && audiobooks.length > 0 ? <Txt variant="small">{audiobooksError}</Txt> : null}

        <View className={`flex-row items-center gap-3 rounded-[28px] border border-line p-4 ${goalDone ? 'bg-greenSoft' : 'bg-card'}`}>
          <View className="flex-1 gap-2">
            <Txt variant="label">Vandaag</Txt>
            <Footprints filled={feet} />
          </View>
          <View
            className={`items-center ${goalDone ? '' : 'opacity-25'}`}
            accessibilityLabel={goalDone ? 'Dagdoel gehaald' : 'Dagdoel nog niet gehaald'}
          >
            <Icon name="star" size={52} color={colors.gold} />
          </View>
        </View>

        <Txt variant="h3">Stickerboek</Txt>
        {audiobooks.length === 0 && rewardStickers.length === 0 ? (
          <Txt variant="small">Je stickers verschijnen hier zodra er luisterboeken klaarstaan.</Txt>
        ) : (
          <View className="flex-row flex-wrap justify-between gap-y-3.5">
            {audiobooks.map((book) => {
              const earned = earnedIds.has(book.id);
              const unlocked = !permissions.loading && !permissions.error && unlockedIds.has(book.id);
              const status = earned
                ? 'sticker verdiend'
                : permissions.loading
                  ? 'wordt geladen'
                  : permissions.error
                    ? 'niet beschikbaar'
                    : permissions.blockedIds.has(book.id)
                  ? 'niet beschikbaar'
                  : unlocked
                    ? 'nog te verdienen'
                    : 'op slot';
              return (
                <View
                  key={book.id}
                  className="w-[30%] items-center gap-1.5"
                  accessible
                  accessibilityLabel={`${book.title}: ${status}`}
                >
                  <View className="h-[92px] w-[92px]">
                    <AudiobookCover
                      book={book}
                      className={`h-[92px] w-[92px] rounded-full ${earned ? 'border-[5px] border-gold' : 'border-[3px] border-dashed border-dash opacity-50'}`}
                      placeholderClassName="rounded-full"
                      style={{ width: 92, height: 92, borderRadius: 46 }}
                      imageStyle={{ width: 92, height: 92, borderRadius: 46 }}
                    />
                    <View
                      className={`absolute -right-0.5 -bottom-0.5 h-9 w-9 items-center justify-center rounded-full border-[3px] border-cream ${earned ? 'bg-green' : 'bg-card'}`}
                    >
                      {earned ? (
                        <Icon name="check" size={18} color={colors.white} />
                      ) : unlocked ? (
                        <Icon name="foot" size={18} color={colors.greenDark} />
                      ) : (
                        <Icon name="lock" size={18} />
                      )}
                    </View>
                  </View>
                  <Text className="text-center font-nunito-semi text-[13px] leading-[18px] text-ink">{book.title}</Text>
                </View>
              );
            })}
            {rewardStickers.map((reward) => {
              const stickerImage =
                reward.stickerAssetKey && isImageAssetKey(reward.stickerAssetKey)
                  ? images[reward.stickerAssetKey]
                  : images.pip;
              return (
                <View
                  key={reward.id}
                  className="w-[30%] items-center gap-1.5"
                  accessible
                  accessibilityLabel={`${reward.name}: sticker verdiend`}
                >
                  <View className="h-[92px] w-[92px]">
                    <Image
                      source={stickerImage}
                      className="h-[92px] w-[92px] rounded-full border-[5px] border-gold"
                      contentFit="cover"
                    />
                    <View className="absolute -right-0.5 -bottom-0.5 h-9 w-9 items-center justify-center rounded-full border-[3px] border-cream bg-green">
                      <Icon name="check" size={18} color={colors.white} />
                    </View>
                  </View>
                  <Text className="text-center font-nunito-semi text-[13px] leading-[18px] text-ink">{reward.name}</Text>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
