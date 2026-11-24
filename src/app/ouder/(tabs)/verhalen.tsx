import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { ChildHeader, NoChild } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { getGedownloadeAudioboeken } from '@/db/gedownloadeAudioboeken';
import type { GedownloadAudioboek } from '@/db/gedownloadeAudioboeken';
import { chapterStart, clock, minutes, stories, Story, storySeconds } from '@/data/stories';
import { downloadAudioboek } from '@/state/audioboekDownload';
import { getAudiobooks } from '@/state/audiobookApi';
import type { AudiobookDto } from '@/types/audiobook';
import { Child, isUnlocked, progressFor, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

type Filter = 'alle' | 'van-jou';

export default function Verhalenplank() {
  const { child } = useParentChild();
  const db = useSQLiteContext();
  const [filter, setFilter] = useState<Filter>('alle');
  const [downloaded, setDownloaded] = useState<GedownloadAudioboek[]>([]);
  const [downloadsLoading, setDownloadsLoading] = useState(true);
  const [downloadsError, setDownloadsError] = useState<string | null>(null);

  const refreshDownloaded = useCallback(async () => {
    setDownloadsLoading(true);
    setDownloadsError(null);
    try {
      setDownloaded(await getGedownloadeAudioboeken(db));
    } catch (error) {
      console.warn('[audiobook-download] De lokale audioboeken konden niet worden geladen.', error);
      setDownloadsError('Je downloads konden niet worden geladen.');
    } finally {
      setDownloadsLoading(false);
    }
  }, [db]);

  useEffect(() => {
    void refreshDownloaded();
  }, [refreshDownloaded]);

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
          <FilterButton label={`Van jou · ${downloaded.length}`} selected={filter === 'van-jou'} onPress={() => setFilter('van-jou')} />
        </View>

        {open.map((story) => (
          <OpenStory key={story.id} child={child} story={story} />
        ))}

        {filter === 'alle' && locked.length > 0 && (
          <View className="gap-[13px]">
            <T size={20} weight="extra" color={plank.title}>
              Om te ontdekken
            </T>
            {locked.map((story) => (
              <LockedStory key={story.id} child={child} story={story} />
            ))}
          </View>
        )}

        {filter === 'alle' && <AudiobookCatalog downloadedIds={new Set(downloaded.map((book) => book.id))} onDownloaded={refreshDownloaded} />}
        {filter === 'van-jou' && (
          <DownloadedAudiobooks books={downloaded} loading={downloadsLoading} error={downloadsError} onRetry={refreshDownloaded} />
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
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);
  const started = position > 0;

  const listen = () => {
    if (p.done) restartStory(child.id, story.id);
    else setActiveStory(child.id, story.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id } });
  };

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
          <PillButton label={p.done ? 'Opnieuw' : 'Luisteren'} icon="play-18" height={42} size={16} onPress={listen} />
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Glyph name="headphones-15" />
        <T size={13} color={plank.accent} className="flex-1">
          {p.done ? 'Uitgeluisterd, sticker verdiend' : started ? `Je bent bij ${clock(position)} van ${clock(total)}` : 'Nog niet begonnen'}
        </T>
      </View>
    </View>
  );
}

function DownloadedAudiobooks({
  books,
  loading,
  error,
  onRetry,
}: {
  books: GedownloadAudioboek[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <View className="gap-3">
      <T size={20} weight="extra" color={plank.title}>
        Gedownload op dit toestel
      </T>
      {loading ? (
        <T size={14} color={plank.textSoft}>
          Downloads laden…
        </T>
      ) : error ? (
        <View className="gap-2 rounded-3xl bg-plank-card p-4">
          <T size={14} color="#B3261E">{error}</T>
          <PillButton label="Opnieuw proberen" variant="secondary" height={40} size={14} onPress={onRetry} />
        </View>
      ) : books.length === 0 ? (
        <View className="gap-1 rounded-3xl bg-plank-card p-4">
          <T size={16} weight="extra" color={plank.title}>
            Je hebt nog geen audioboeken gedownload.
          </T>
          <T size={13} color={plank.textSoft}>
            Ga naar Alle verhalen om een audioboek te downloaden. Je downloads blijven op dit toestel bewaard.
          </T>
        </View>
      ) : (
        books.map((book) => (
          <AudiobookCard
            key={book.id}
            title={book.title}
            description={book.description}
            fileType={book.fileType}
            fileSize={book.fileSize}
          />
        ))
      )}
    </View>
  );
}

function AudiobookCatalog({
  downloadedIds,
  onDownloaded,
}: {
  downloadedIds: Set<string>;
  onDownloaded: () => Promise<void>;
}) {
  const db = useSQLiteContext();
  const [books, setBooks] = useState<AudiobookDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBooks(await getAudiobooks());
    } catch (loadError) {
      console.warn('[audiobook-api] De catalogus kon niet worden geladen.', loadError);
      setError(loadError instanceof Error ? loadError.message : 'De audioboeken konden niet worden geladen.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const download = async (book: AudiobookDto) => {
    setDownloadingId(book.id);
    setDownloadError(null);
    try {
      await downloadAudioboek(db, book);
      await onDownloaded();
    } catch (downloadFailure) {
      console.warn(`[audiobook-download] ${book.id} kon niet worden opgeslagen.`, downloadFailure);
      setDownloadError(downloadFailure instanceof Error ? downloadFailure.message : 'Het audioboek kon niet worden gedownload.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View className="gap-3">
      <T size={20} weight="extra" color={plank.title}>
        Audioboeken om te downloaden
      </T>
      {loading ? (
        <T size={14} color={plank.textSoft}>
          Audioboeken laden…
        </T>
      ) : error ? (
        <View className="gap-2 rounded-3xl bg-plank-card p-4">
          <T size={14} color="#B3261E">{error}</T>
          <PillButton label="Opnieuw proberen" variant="secondary" height={40} size={14} onPress={loadCatalog} />
        </View>
      ) : books.length === 0 ? (
        <T size={14} color={plank.textSoft}>
          Er staan geen audioboeken klaar om te downloaden.
        </T>
      ) : (
        books.map((book) => {
          const isDownloaded = downloadedIds.has(book.id);
          const isDownloading = downloadingId === book.id;
          return (
            <AudiobookCard
              key={book.id}
              title={book.title}
              description={book.description}
              fileType={book.fileType}
              fileSize={book.fileSize}
              action={
                <PillButton
                  label={isDownloaded ? 'Gedownload' : isDownloading ? 'Downloaden…' : 'Download'}
                  icon={isDownloaded ? undefined : 'arrow-circle-down'}
                  height={42}
                  size={14}
                  onPress={() => void download(book)}
                  disabled={isDownloaded || downloadingId !== null}
                />
              }
            />
          );
        })
      )}
      {downloadError && (
        <T size={13} color="#B3261E">
          {downloadError}
        </T>
      )}
    </View>
  );
}

function AudiobookCard({
  title,
  description,
  fileType,
  fileSize,
  action,
}: {
  title: string;
  description: string;
  fileType: string;
  fileSize: number;
  action?: React.ReactNode;
}) {
  return (
    <View className="gap-2.5 rounded-3xl bg-plank-card p-3.5">
      <T size={18} weight="extra" color={plank.title}>
        {title}
      </T>
      {!!description && <T size={13} color={plank.textSoft}>{description}</T>}
      <T size={12} color={plank.accent}>
        {fileType} · {formatFileSize(fileSize)}
      </T>
      {action}
    </View>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
