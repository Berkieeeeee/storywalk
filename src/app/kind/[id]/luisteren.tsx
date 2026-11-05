import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Icon } from '@/components/Icon';
import { Image } from '@/components/NativeWindImage';
import { PillButton, ProgressBar, RoundButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { chapterSeconds, clock, stories, storySeconds, timelineFor } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { useStepCounter } from '@/hooks/useStepCounter';
import { progressFor, todayKey, useApp } from '@/state/AppState';
import { plank } from '@/theme';

const SKIP_SECONDS = 15;

export default function Luisterboek() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getChild, addSteps, addListened, completeChapter } = useApp();
  const { read, stop } = useReader();
  const focused = useIsFocused();
  const child = getChild(id);

  const story = stories.find((s) => s.id === child?.activeStoryId) ?? stories[0];
  const p = child ? progressFor(child, story.id) : { chapter: 0, bank: 0, done: false };
  const lines = timelineFor(story);
  const total = storySeconds(story);
  const firstLine = (chapter: number) => lines.findIndex((l) => l.chapter === chapter);

  const [index, setIndex] = useState(() => (p.done ? 0 : firstLine(p.chapter)));
  const [playing, setPlaying] = useState(true);
  const [restart, setRestart] = useState(0);
  const [tick, setTick] = useState(0);
  const [showChapters, setShowChapters] = useState(false);
  const token = useRef(0);

  const line = lines[index];
  // Een hoofdstuk is te horen als het al eerder is voorgelezen, of als er genoeg stapjes voor zijn gezet.
  const canHear = (chapter: number) => p.done || chapter < p.chapter || (chapter === p.chapter && p.bank >= story.chapters[chapter].steps);
  const available = canHear(line.chapter);
  const speaking = !!child && playing && available && focused;
  const stepsNeeded = Math.max(0, story.chapters[line.chapter].steps - p.bank);

  // Stapjes tellen alleen als dit scherm bovenaan staat, anders tellen ze dubbel met de loopmodus.
  const stepStatus = useStepCounter(!!child && focused, (delta) => child && addSteps(child.id, delta));

  const taskEnabled = (type?: 'balans' | 'snel') =>
    !!child && !!type && (type === 'balans' ? child.settings.balanceTasks : child.settings.fastTasks);

  function next() {
    if (!child) return;
    if (!line.last) {
      setIndex(index + 1);
      return;
    }
    if (!p.done && line.chapter === p.chapter) {
      const task = story.chapters[line.chapter].task;
      if (task && taskEnabled(task.type)) {
        router.push({ pathname: '/kind/[id]/opdracht', params: { id: child.id } });
        return;
      }
      completeChapter(child.id);
      if (line.chapter === story.chapters.length - 1) {
        router.replace({ pathname: '/kind/[id]/beloning', params: { id: child.id, story: story.id } });
        return;
      }
    }
    if (index + 1 < lines.length) setIndex(index + 1);
    else setPlaying(false);
  }

  useEffect(() => {
    if (!speaking || !child) return;
    const mine = ++token.current;
    setTick(0);
    read(line.text, () => {
      if (token.current !== mine) return;
      addListened(child.id, line.seconds);
      next();
    });
    return () => {
      token.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speaking, index, restart]);

  useEffect(() => {
    if (!speaking) return;
    const t = setInterval(() => setTick((s) => Math.min(s + 1, line.seconds)), 1000);
    return () => clearInterval(t);
  }, [speaking, index, restart, line.seconds]);

  // Het hoofdstuk is ergens anders afgerond (na een opdracht of in de loopmodus): ga verder met het volgende.
  const prevChapter = useRef(p.chapter);
  useEffect(() => {
    const prev = prevChapter.current;
    prevChapter.current = p.chapter;
    if (p.chapter > prev && line.chapter === prev) setIndex(firstLine(p.chapter));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.chapter]);

  if (!child) return <Redirect href="/kind" />;

  const elapsed = Math.min(total, line.start + tick);
  const today = child.days[todayKey()] ?? 0;
  const chapter = story.chapters[line.chapter];

  const jump = (to: number) => {
    token.current++;
    stop();
    setIndex(to);
    setTick(0);
    setRestart((r) => r + 1);
  };

  const togglePlay = () => {
    if (!available) {
      read(`Loop nog ${stepsNeeded} stapjes, dan vertelt Pip verder.`);
      return;
    }
    if (playing) {
      token.current++;
      stop();
      setPlaying(false);
      return;
    }
    if (p.done && index === lines.length - 1) jump(0);
    else setRestart((r) => r + 1);
    setPlaying(true);
  };

  const skip = (delta: number) => {
    const target = Math.max(0, elapsed + delta);
    let to = lines.findIndex((l) => l.start + l.seconds > target);
    if (to < 0) to = lines.length - 1;
    if (delta > 0) {
      // Vooruitspoelen kan alleen tot het einde van wat het kind al mag horen.
      const lastChapter = p.done ? story.chapters.length - 1 : canHear(p.chapter) ? p.chapter : p.chapter - 1;
      const limit = lines.reduce((acc, l, k) => (l.chapter <= lastChapter ? k : acc), -1);
      to = Math.min(Math.max(to, index + 1), limit);
      if (to <= index) return;
    }
    jump(to);
  };

  const goWalk = () => {
    token.current++;
    stop();
    router.push({ pathname: '/kind/[id]/lopen', params: { id: child.id } });
  };

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="flex-grow items-center gap-5 px-6 pt-2.5 pb-4">
        <View className="self-stretch flex-row items-center justify-between">
          <RoundButton
            label="Speler sluiten"
            onPress={() => {
              token.current++;
              stop();
              router.back();
            }}
          >
            <Glyph name="chevron-down-24" />
          </RoundButton>
          <T size={14} weight="extra" color={plank.accent}>
            Luisterboek
          </T>
          <RoundButton label="Zin opnieuw voorlezen" bg="transparent" onPress={() => jump(index)}>
            <Glyph name="volume-24" />
          </RoundButton>
        </View>

        <Image source={images[story.cover]} className="h-[282px] w-[282px] rounded-[14px]" contentFit="cover" accessibilityLabel={story.title} />

        <View className="self-stretch gap-1.5">
          <T size={27} weight="extra" color={plank.title} center>
            {story.title}
          </T>
          <T size={16} center>
            Hoofdstuk {line.chapter + 1} · {chapter.title}
          </T>
        </View>

        <View className="self-stretch gap-2" accessible accessibilityLabel={`${clock(elapsed)} van ${clock(total)}`}>
          <ProgressBar value={elapsed / total} height={9} />
          <View className="flex-row justify-between">
            <T size={14} weight="extra" color={plank.accent}>
              {clock(elapsed)}
            </T>
            <T size={14} weight="semi">
              {clock(total)}
            </T>
          </View>
        </View>

        <View className="flex-row items-center justify-center gap-6">
          <SkipButton label={`${SKIP_SECONDS} seconden terug`} icon="rotate-ccw-30" onPress={() => skip(-SKIP_SECONDS)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={!available ? 'Wat moet ik doen?' : playing ? 'Pauze' : 'Afspelen'}
            onPress={togglePlay}
            className="h-[86px] w-[86px] items-center justify-center rounded-full bg-plank-accent active:opacity-[0.85]"
          >
            {playing && available ? <Glyph name="pause-36" /> : <Glyph name="play-24" size={36} />}
          </Pressable>
          <SkipButton label={`${SKIP_SECONDS} seconden vooruit`} icon="rotate-cw-30" onPress={() => skip(SKIP_SECONDS)} />
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setShowChapters(true)}
          className="h-11 flex-row items-center gap-2"
        >
          <Glyph name="list-music-22" />
          <T size={16} weight="extra" color={plank.accent}>
            Hoofdstukken
          </T>
          <Glyph name="chevron-right-20" size={18} />
        </Pressable>

        {!available && (
          <View className="self-stretch gap-3 rounded-3xl bg-plank-peach p-4">
            <T size={16} weight="extra" color={plank.title}>
              Loop nog {stepsNeeded} stapjes, dan vertelt Pip verder.
            </T>
            <T size={13} color={plank.textSoft}>
              {stepStatus === 'active'
                ? 'Je stapjes tellen ook mee terwijl dit scherm openstaat.'
                : stepStatus === 'denied'
                  ? 'Geef toestemming voor de stappenteller, dan tellen je stapjes mee.'
                  : 'De stappenteller werkt niet op dit toestel.'}
            </T>
            <View className="flex-row flex-wrap gap-2.5">
              <PillButton label="Ga lopen" icon="play-18" height={42} size={16} onPress={goWalk} />
              {stepStatus !== 'active' && (
                <PillButton label="+ 20 stapjes (test)" variant="secondary" height={42} size={15} onPress={() => addSteps(child.id, 20)} />
              )}
            </View>
          </View>
        )}

        <View className="mt-auto self-stretch flex-row items-center gap-3 rounded-3xl bg-plank-card p-[17px]">
          <Glyph name="footprints-28" />
          <View className="flex-1 gap-0.5">
            <T size={20} weight="extra" color={plank.title}>
              {today} stappen
            </T>
            <T size={13} color={plank.accent}>
              Vandaag · doel {child.settings.dailyGoal}
            </T>
          </View>
          <Glyph name="pip" size={42} />
        </View>
      </ScrollView>

      <Modal visible={showChapters} transparent animationType="slide" onRequestClose={() => setShowChapters(false)}>
        <Pressable accessibilityLabel="Sluiten" onPress={() => setShowChapters(false)} className="flex-1 bg-[#1C1B17]/[0.35]" />
        <View className="gap-1.5 rounded-t-[28px] bg-plank-paper px-6 pt-6 pb-9">
          <T size={21} weight="extra" color={plank.title} className="mb-1.5">
            Hoofdstukken
          </T>
          {story.chapters.map((c, i) => {
            const heard = p.done || i < p.chapter;
            const open = canHear(i);
            const current = i === line.chapter;
            const status = heard ? 'Gehoord' : open ? 'Nu' : i === p.chapter ? `Nog ${stepsNeeded} stapjes` : 'Op slot';
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityState={{ disabled: !open, selected: current }}
                accessibilityLabel={`Hoofdstuk ${i + 1}, ${c.title}, ${status}`}
                disabled={!open}
                onPress={() => {
                  setShowChapters(false);
                  jump(firstLine(i));
                  setPlaying(true);
                }}
                className={`flex-row items-center gap-3 rounded-[18px] px-3.5 py-3 ${current ? 'bg-plank-peach' : 'bg-plank-cardSoft'}`}
              >
                <T size={15} weight="extra" color={plank.accent} className="w-[18px]">
                  {i + 1}
                </T>
                <View className="flex-1">
                  <T size={15} weight={current ? 'extra' : 'semi'} color={open ? plank.text : plank.textSoft}>
                    {c.title}
                  </T>
                  <T size={12} color={plank.accent}>
                    {clock(chapterSeconds(story, i))} · {status}
                  </T>
                </View>
                {heard ? (
                  <Icon name="check" size={20} color={plank.accent} />
                ) : open ? (
                  <Icon name="play" size={20} color={plank.accent} />
                ) : (
                  <Glyph name="lock-15" size={18} />
                )}
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SkipButton({ label, icon, onPress }: { label: string; icon: 'rotate-ccw-30' | 'rotate-cw-30'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="w-[66px] items-center gap-1">
      <Glyph name={icon} />
      <T size={13} weight="extra" color={plank.accent} leading={1.2}>
        {SKIP_SECONDS} sec
      </T>
    </Pressable>
  );
}
