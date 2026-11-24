import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { getBoekDownloadStatus } from '@/db/audiobestanden';
import { chapterStart, clock, minutes, stories, Story, storySeconds } from '@/data/stories';
import { downloadAudioboek } from '@/state/audioboekDownload';
import type { DownloadVoortgang } from '@/state/audioboekDownload';
import { Child, isUnlocked, progressFor, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

type Filter = 'alle' | 'open';

export default function Verhalenplank() {
  const { child } = useParentChild();
  const [filter, setFilter] = useState<Filter>('alle');

  if (!child) {
    return (
      <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
        <ScrollView contentContainerClassName="gap-[13px] px-6 pt-3.5">
          <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />
          <NoChild />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const open = stories.filter((s) => isUnlocked(child, s));
  const locked = stories.filter((s) => !isUnlocked(child, s)).sort((a, b) => a.unlockAt - b.unlockAt);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-[13px] px-6 pt-3.5 pb-5">
        <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />

        <View role="tablist" className="flex-row gap-1 rounded-full bg-plank-card p-[5px]">
          <FilterButton label="Alle verhalen" selected={filter === 'alle'} onPress={() => setFilter('alle')} />
          <FilterButton label={`Van ${child.name} · ${open.length}`} selected={filter === 'open'} onPress={() => setFilter('open')} />
        </View>

        {open.map((story) => (
          <OpenStory key={story.id} child={child} story={story} />
        ))}

        {filter === 'alle' && locked.length > 0 && (
          <>
            <T size={20} weight="extra" color={plank.title}>
              Om te ontdekken
            </T>
            {locked.map((story) => (
              <LockedStory key={story.id} child={child} story={story} />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function FilterButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      role="tab"
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`h-[39px] flex-1 items-center justify-center rounded-full ${selected ? 'bg-plank-peach' : 'bg-plank-card'}`}
    >
      <T size={15} weight="extra" color={plank.accent}>
        {label}
      </T>
    </Pressable>
  );
}

function OpenStory({ child, story }: { child: Child; story: Story }) {
  const { setActiveStory, restartStory } = useApp();
  const db = useSQLiteContext();
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);
  const started = position > 0;
  const [downloading, setDownloading] = useState(false);
  const [downloadState, setDownloadState] = useState({ aantal_bestanden: 0, aantal_gedownload: 0 });
  const [downloadProgress, setDownloadProgress] = useState<DownloadVoortgang>({ klaar: 0, totaal: 0 });
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getBoekDownloadStatus(db, story.id)
      .then((status) => {
        if (active) setDownloadState(status);
      })
      .catch((error: unknown) => {
        if (active) setDownloadError(error instanceof Error ? error.message : 'De downloadstatus kon niet worden geladen.');
      });
    return () => {
      active = false;
    };
  }, [db, story.id]);

  const listen = () => {
    if (p.done) restartStory(child.id, story.id);
    else setActiveStory(child.id, story.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
  };

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    setDownloadProgress({ klaar: 0, totaal: 0 });
    try {
      const result = await downloadAudioboek(db, story.id, setDownloadProgress);
      setDownloadState({ aantal_bestanden: result.totaal, aantal_gedownload: result.klaar });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Het audioboek kon niet worden gedownload.';
      setDownloadError(message);
      Alert.alert('Download mislukt', message);
      try {
        setDownloadState(await getBoekDownloadStatus(db, story.id));
      } catch (statusError) {
        console.warn('[audioboek-download] De downloadstatus kon niet worden vernieuwd.', statusError);
      }
    } finally {
      setDownloading(false);
    }
  };

  const volledigGedownload =
    downloadState.aantal_bestanden > 0 && downloadState.aantal_gedownload === downloadState.aantal_bestanden;
  const downloadLabel = downloading
    ? `${downloadProgress.klaar}/${downloadProgress.totaal || '…'}`
    : volledigGedownload
      ? 'Gedownload'
      : downloadState.aantal_gedownload > 0
        ? 'Verder downloaden'
        : 'Download';

  return (
    <View className="gap-3 rounded-3xl bg-plank-card p-3.5">
      <View className="flex-row items-center gap-4">
        <Image source={images[story.cover]} className="h-[124px] w-[100px] rounded-[14px]" contentFit="cover" />
        <View className="flex-1 items-start gap-2">
          <T size={20} weight="extra" color={plank.title}>
            {story.title}
          </T>
          <T size={13} color={plank.accent}>
            {minutes(total)} • van {child.name}
          </T>
          <View className="flex-row items-center gap-3">
            <PillButton label={p.done ? 'Opnieuw' : 'Luisteren'} icon="play-18" height={42} size={16} onPress={listen} />
            <PillButton
              label={downloadLabel}
              icon="arrow-circle-down"
              height={42}
              size={14}
              onPress={download}
              disabled={downloading || volledigGedownload}
            />
          </View>
        </View>
      </View>
      {downloadError && (
        <T size={12} color="#B3261E">
          {downloadError}
        </T>
      )}
      <View className="flex-row items-center gap-2">
        <Glyph name="headphones-15" />
        <T size={13} color={plank.accent} className="flex-1">
          {p.done ? 'Uitgeluisterd, sticker verdiend' : started ? `Je bent bij ${clock(position)} van ${clock(total)}` : 'Nog niet begonnen'}
        </T>
      </View>
    </View>
  );
}

function LockedStory({ child, story }: { child: Child; story: Story }) {
  const toGo = story.unlockAt - child.totalSteps;
  return (
    <View
      accessible
      accessibilityLabel={`${story.title}, op slot. Gaat open bij ${story.unlockAt} stappen, nog ${toGo} stapjes.`}
      className="flex-row items-center gap-4 rounded-3xl border border-plank-line bg-plank-cardSoft p-3.5"
    >
      <Image source={images[story.cover]} className="h-[124px] w-[100px] rounded-[14px]" contentFit="cover" />
      <View className="flex-1 gap-[7px]">
        <T size={20} weight="extra" color={plank.title}>
          {story.title}
        </T>
        <T size={13}>{minutes(storySeconds(story))} • luisterverhaal</T>
        <View className="flex-row items-center gap-[5px]">
          <Glyph name="lock-15" />
          <T size={14} weight="extra" color={plank.accent}>
            {story.unlockAt} stappen
          </T>
        </View>
        <T size={14} color={plank.textSoft}>
          {toGo} stapjes te gaan
        </T>
      </View>
    </View>
  );
}
