import { Image } from 'expo-image';
import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { CircleButton, ProgressRing, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { chapterSeconds, stories } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { useStepCounter } from '@/hooks/useStepCounter';
import { progressFor, useApp } from '@/state/AppState';
import { colors, fonts } from '@/theme';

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
  if (p.done) return <View style={{ flex: 1, backgroundColor: colors.night }} />;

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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.night }}>
      <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24, gap: 20 }}>
        <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 24, backgroundColor: colors.night2 }}>
            <Icon name={reading ? 'speaker' : 'feet'} size={20} color={colors.moon} />
            <Txt variant="label" color={colors.moon}>
              {reading ? 'Pip vertelt' : phase === 'paused' ? 'Pauze' : 'Lopen maar!'}
            </Txt>
          </View>
          <View style={{ width: 56 }} />
        </View>

        <ProgressRing size={270} progress={progress} track={colors.night2} fill={colors.gold}>
          <Image source={images[story.cover]} style={{ width: 186, height: 186, borderRadius: 93 }} contentFit="cover" />
          <View style={{ position: 'absolute', bottom: -10, paddingHorizontal: 18, paddingVertical: 4, borderRadius: 22, backgroundColor: colors.gold }}>
            <Txt variant="h2" color={colors.night}>
              {reading ? `${p.chapter + 1}/${story.chapters.length}` : remaining}
            </Txt>
          </View>
        </ProgressRing>

        <View style={{ alignItems: 'center', gap: 4 }}>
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
          <ScrollView style={{ alignSelf: 'stretch', maxHeight: 150, borderRadius: 20, backgroundColor: colors.night3 }} contentContainerStyle={{ padding: 16 }}>
            <Txt color={colors.nightText} style={{ fontSize: 17, lineHeight: 25 }}>
              {chapter.text}
            </Txt>
          </ScrollView>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 20, backgroundColor: colors.night3 }}>
            <Icon name="bag" size={26} color={colors.moon} />
            <Txt color={colors.nightText} style={{ fontFamily: fonts.bodyBold, fontSize: 15 }}>
              {stepStatus === 'active' ? 'De telefoon mag in je tasje' : stepStatus === 'denied' ? 'Geef toestemming voor de stappenteller' : 'Stappenteller niet beschikbaar'}
            </Txt>
          </View>
        )}

        <View style={{ marginTop: 'auto', alignItems: 'center', gap: 14 }}>
          {stepStatus !== 'active' && phase === 'walking' && (
            <Pressable
              accessibilityRole="button"
              onPress={() => addSteps(child.id, 20)}
              style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, borderWidth: 2, borderColor: colors.night2 }}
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
