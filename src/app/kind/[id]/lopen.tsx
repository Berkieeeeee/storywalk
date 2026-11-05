import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from '@/components/NativeWindImage';
import { Icon } from '@/components/Icon';
import { CircleButton, ProgressRing, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { chapterSeconds, stories } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { useStepCounter } from '@/hooks/useStepCounter';
import { progressFor, useApp } from '@/state/AppState';
import { colors } from '@/theme';

type Phase = 'walking' | 'reading' | 'paused';

export default function Loopmodus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getChild, addSteps, addListened, completeChapter } = useApp();
  const { read, stop } = useReader();
  const [phase, setPhase] = useState<Phase>('walking');
  const focused = useIsFocused();
  const child = getChild(id);

  const story = stories.find((s) => s.id === child?.activeStoryId) ?? stories[0];
  const p = child ? progressFor(child, story.id) : { chapter: 0, bank: 0, done: false };
  const chapter = story.chapters[p.chapter];
  const ready = p.bank >= chapter.steps;
  const remaining = Math.max(0, chapter.steps - p.bank);

  const stepStatus = useStepCounter(!!child && phase !== 'paused' && focused, (delta) => child && addSteps(child.id, delta));

  const taskEnabled = (type?: 'balans' | 'snel') =>
    !!child && !!type && (type === 'balans' ? child.settings.balanceTasks : child.settings.fastTasks);

  const finishChapter = useCallback(
    (chapterIndex: number) => {
      if (!child) return;
      const last = chapterIndex === story.chapters.length - 1;
      completeChapter(child.id);
      if (last) router.replace({ pathname: '/kind/[id]/beloning', params: { id: child.id, story: story.id } });
      else setPhase('walking');
    },
    [child, completeChapter, story],
  );

  // Een nieuw hoofdstuk begint zodra er genoeg stapjes zijn gezet.
  const readingChapter = useRef<number | null>(null);
  useEffect(() => {
    if (!child || p.done || phase !== 'walking' || !ready) return;
    const index = p.chapter;
    readingChapter.current = index;
    setPhase('reading');
    read(`${chapter.title}. ${chapter.text}`, () => {
      if (readingChapter.current !== index) return;
      readingChapter.current = null;
      addListened(child.id, chapterSeconds(story, index));
      if (chapter.task && taskEnabled(chapter.task.type)) {
        router.push({ pathname: '/kind/[id]/opdracht', params: { id: child.id } });
      } else {
        finishChapter(index);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, ready, p.chapter, p.done]);

  // Terug van een opdracht: het hoofdstuk is dan al afgerond.
  useEffect(() => {
    setPhase((ph) => (ph === 'reading' && readingChapter.current === null ? 'walking' : ph));
  }, [p.chapter]);

  if (!child) return <Redirect href="/kind" />;
  if (p.done) return <View className="flex-1 bg-night" />;

  const togglePause = () => {
    if (phase === 'paused') setPhase('walking');
    else {
      readingChapter.current = null;
      stop();
      setPhase('paused');
    }
  };

  const reading = phase === 'reading';
  const progress = reading ? 1 : chapter.steps === 0 ? 1 : p.bank / chapter.steps;

  return (
    <SafeAreaView className="flex-1 bg-night">
      <View className="flex-1 items-center gap-5 px-6 pt-2 pb-6">
        <View className="self-stretch flex-row items-center justify-between">
          <CircleButton
            icon="back"
            label="Stoppen met lopen"
            bg={colors.night2}
            color={colors.moon}
            onPress={() => {
              readingChapter.current = null;
              stop();
              router.back();
            }}
          />
          <View className="flex-row items-center gap-2.5 rounded-3xl bg-night2 px-[18px] py-2.5">
            <Icon name={reading ? 'speaker' : 'feet'} size={20} color={colors.moon} />
            <Txt variant="label" color={colors.moon}>
              {reading ? 'Pip vertelt' : phase === 'paused' ? 'Pauze' : 'Lopen maar!'}
            </Txt>
          </View>
          <View className="w-14" />
        </View>

        <ProgressRing size={270} progress={progress} track={colors.night2} fill={colors.gold}>
          <Image source={images[story.cover]} className="h-[186px] w-[186px] rounded-full" contentFit="cover" />
          <View className="absolute -bottom-2.5 rounded-[22px] bg-gold px-[18px] py-1">
            <Txt variant="h2" color={colors.night}>
              {reading ? `${p.chapter + 1}/${story.chapters.length}` : remaining}
            </Txt>
          </View>
        </ProgressRing>

        <View className="items-center gap-1">
          <Txt variant="h2" color={colors.white} center>
            {reading ? chapter.title : phase === 'paused' ? 'Even rusten' : 'Blijf lopen!'}
          </Txt>
          <Txt center color={colors.nightText}>
            {reading
              ? story.title
              : phase === 'paused'
                ? 'Pauze is altijd oké. Tik op de knop als je weer verder wilt.'
                : `Nog ${remaining} stapjes, dan vertelt Pip verder.`}
          </Txt>
        </View>

        {reading ? (
          <ScrollView className="max-h-[150px] self-stretch rounded-[20px] bg-night3" contentContainerClassName="p-4">
            <Txt color={colors.nightText} className="text-[17px] leading-[25px]">
              {chapter.text}
            </Txt>
          </ScrollView>
        ) : (
          <View className="flex-row items-center gap-3 rounded-[20px] bg-night3 px-[18px] py-3">
            <Icon name="bag" size={26} color={colors.moon} />
            <Txt color={colors.nightText} className="font-nunito-bold text-[15px]">
              {stepStatus === 'active' ? 'De telefoon mag in je tasje' : stepStatus === 'denied' ? 'Geef toestemming voor de stappenteller' : 'Stappenteller niet beschikbaar'}
            </Txt>
          </View>
        )}

        <View className="mt-auto items-center gap-3.5">
          {stepStatus !== 'active' && phase === 'walking' && (
            <Pressable
              accessibilityRole="button"
              onPress={() => addSteps(child.id, 20)}
              className="rounded-[20px] border-2 border-night2 px-[18px] py-2.5"
            >
              <Txt variant="label" color={colors.moon}>
                + 20 stapjes (test)
              </Txt>
            </Pressable>
          )}
          <CircleButton
            icon={phase === 'paused' ? 'play' : 'pause'}
            label={phase === 'paused' ? 'Verder' : 'Pauze'}
            size={100}
            bg={colors.moon}
            color={colors.night}
            onPress={togglePause}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
