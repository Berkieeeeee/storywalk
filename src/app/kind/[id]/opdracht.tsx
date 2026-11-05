import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Button, Card, CircleButton, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';
import { stories } from '@/data/stories';
import { useReader } from '@/hooks/useReader';
import { useStepCounter } from '@/hooks/useStepCounter';
import { progressFor, useApp } from '@/state/AppState';
import { colors } from '@/theme';

const WORDS = ['Eén', 'Twee', 'Drie', 'Vier', 'Vijf'];

export default function Opdracht() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getChild, completeChapter, addSteps } = useApp();
  const { read } = useReader();
  const child = getChild(id);
  const story = stories.find((s) => s.id === child?.activeStoryId) ?? stories[0];
  const p = child ? progressFor(child, story.id) : null;
  const task = p ? story.chapters[p.chapter]?.task : undefined;
  const target = task?.type === 'snel' ? 10 : 5;

  const [count, setCount] = useState(0);
  const [running, setRunning] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    if (task) read(`${task.title}. ${task.instruction}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Balans: tel rustig tot vijf.
  useEffect(() => {
    if (!running || task?.type !== 'balans') return;
    const t = setInterval(() => setCount((c) => Math.min(target, c + 1)), 1200);
    return () => clearInterval(t);
  }, [running, task?.type, target]);

  // Snel: tel echte stapjes.
  const stepStatus = useStepCounter(running && task?.type === 'snel', (delta) => {
    if (child) addSteps(child.id, delta);
    setCount((c) => Math.min(target, c + delta));
  });

  useEffect(() => {
    if (!running || count === 0) return;
    if (task?.type === 'balans') read(WORDS[count - 1]);
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    if (count >= target && !finished.current) {
      finished.current = true;
      setTimeout(() => read('Goed zo!', done), 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  if (!child || !task) return <Redirect href="/kind" />;

  function done() {
    if (!child) return;
    const last = p!.chapter === story.chapters.length - 1;
    completeChapter(child.id);
    if (last) router.replace({ pathname: '/kind/[id]/beloning', params: { id: child.id, story: story.id } });
    else router.back();
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <CircleButton icon="speaker" label="Lees de opdracht voor" size={60} bg={colors.clay} color={colors.white} onPress={() => read(`${task.title}. ${task.instruction}`)} />
        <Txt variant="h2" style={{ flex: 1 }}>
          {task.title}
        </Txt>
      </View>

      <Image source={images[story.cover]} style={{ width: '100%', height: 260, borderRadius: 32 }} contentFit="cover" />

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        {task.type === 'balans' ? <Icon name="figure" size={70} /> : <Icon name="feet" size={70} color={colors.ink} />}
        <View style={{ flex: 1, gap: 10 }}>
          <Txt variant="h3">{task.instruction}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityLabel={`${count} van de ${target}`}>
            {Array.from({ length: target }).map((_, i) => (
              <View key={i} style={{ width: target > 5 ? 20 : 30, height: target > 5 ? 20 : 30, borderRadius: 15, backgroundColor: i < count ? colors.green : colors.sand }} />
            ))}
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 20, backgroundColor: colors.greenSoft }}>
        <Icon name="heart" size={22} color={colors.greenDark} />
        <Txt color={colors.greenDark} style={{ flex: 1, fontSize: 15 }}>
          {task.type === 'balans' ? 'Houd je vast aan een stoel of muur als dat fijn is.' : 'Kijk goed waar je loopt. Rustig aan mag ook.'}
        </Txt>
      </View>

      <View style={{ marginTop: 'auto', gap: 12 }}>
        {!running ? (
          <Button label={task.type === 'balans' ? 'Ik sta klaar!' : 'Start!'} icon="play" onPress={() => setRunning(true)} />
        ) : task.type === 'snel' && stepStatus !== 'active' ? (
          <Button label="Ik ben er!" icon="check" onPress={() => setCount(target)} />
        ) : null}
        <Button label="Sla over" icon="skip" variant="secondary" onPress={done} />
      </View>
    </Screen>
  );
}
