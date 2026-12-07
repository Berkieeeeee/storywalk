import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { AudiobookCover } from '@/components/AudiobookCover';
import { Glyph } from '@/components/Glyph';
import { Icon } from '@/components/Icon';
import { ChildHeader, confirm, NoChild, notify } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { useAudiobookAccess } from '@/hooks/useAudiobookAccess';
import type { AudiobookCatalogDTO } from '@/state/dto';
import { getAudiobookDownload } from '@/db/audiobookStore';
import { useApp } from '@/state/AppState';
import type { Child } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { downloadAudiobook } from '@/state/audiobooks';
import { plank } from '@/theme';

type Filter = 'alle' | 'open';

export default function Verhalenplank() {
  const { child } = useParentChild();
  const { audiobooks, audiobooksError, audiobooksLoading, refreshAudiobooks } = useApp();
  const { blockedIds, loading: permissionsLoading, error: permissionsError, setAllowed } = useAudiobookAccess(child?.id);
  const [filter, setFilter] = useState<Filter>('alle');
  const [savingPermissionIds, setSavingPermissionIds] = useState<ReadonlySet<string>>(new Set());
  const activeBook = audiobooks.find((book) => book.id === child?.activeStoryId);
  const visibleBooks = filter === 'open' ? (activeBook ? [activeBook] : []) : audiobooks;

  const togglePermission = async (bookId: string, allowed: boolean) => {
    if (!child) return;
    setSavingPermissionIds((current) => new Set(current).add(bookId));
    try {
      await setAllowed(bookId, allowed);
    } finally {
      setSavingPermissionIds((current) => {
        const next = new Set(current);
        next.delete(bookId);
        return next;
      });
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-[13px] px-6 pt-3.5 pb-5">
        <ChildHeader title="Verhalenplank" subtitle="Een wereld om naar te luisteren" size={28} />

        <PillButton
          label="Audioboek uploaden"
          icon="plus-17"
          variant="secondary"
          height={46}
          size={15}
          className="border border-plank-line"
          onPress={() => router.push('../upload')}
        />

        {!child && <NoChild />}
        {audiobooksLoading && audiobooks.length === 0 && <T size={15}>De catalogus wordt geladen…</T>}
        {audiobooksError && (
          <T size={13} color="#B3261E" accessibilityRole="alert">
            {audiobooksError}
          </T>
        )}
        {permissionsError && (
          <T size={13} color="#B3261E" accessibilityRole="alert">
            {permissionsError}
          </T>
        )}

        {child && audiobooks.length > 0 && (
          <>
            <View role="tablist" className="flex-row gap-1 rounded-full bg-plank-card p-[5px]">
              <FilterButton label="Alle luisterboeken" selected={filter === 'alle'} onPress={() => setFilter('alle')} />
              <FilterButton
                label={`Voor ${child.name} · ${activeBook ? 1 : 0}`}
                selected={filter === 'open'}
                onPress={() => setFilter('open')}
              />
            </View>
            {visibleBooks.map((book) => (
              <OpenAudiobook
                key={book.id}
                child={child}
                book={book}
                active={book.id === child.activeStoryId}
                allowed={!blockedIds.has(book.id)}
                permissionDisabled={permissionsLoading || !!permissionsError || savingPermissionIds.has(book.id)}
                onTogglePermission={() => void togglePermission(book.id, blockedIds.has(book.id))}
              />
            ))}
            {filter === 'open' && !activeBook && <T size={14}>Er is nog geen luisterboek geselecteerd voor {child.name}.</T>}
          </>
        )}

        {!audiobooksLoading && audiobooks.length === 0 && (
          <View className="items-center gap-3 rounded-3xl bg-plank-card p-5">
            <Glyph name="book-open-22" size={40} />
            <T size={16} weight="extra" color={plank.title} center>
              Er zijn nog geen luisterboeken in de catalogus
            </T>
            <PillButton label="Opnieuw proberen" variant="secondary" height={44} size={15} onPress={() => void refreshAudiobooks()} />
          </View>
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

function OpenAudiobook({
  child,
  book,
  active,
  allowed,
  permissionDisabled,
  onTogglePermission,
}: {
  child: Child;
  book: AudiobookCatalogDTO;
  active: boolean;
  allowed: boolean;
  permissionDisabled: boolean;
  onTogglePermission: () => void;
}) {
  const { accountId, setActiveAudiobook, deleteLocalAudiobook, deleteDownloadedAudiobook } = useApp();
  const db = useSQLiteContext();
  const [offlineActionBusy, setOfflineActionBusy] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadStatusError, setDownloadStatusError] = useState(false);
  const durationMinutes = Math.floor(book.durationSeconds / 60);

  useEffect(() => {
    if (book.localOnly || !accountId) {
      setDownloaded(false);
      setDownloadStatusError(false);
      return;
    }
    let active = true;
    getAudiobookDownload(db, accountId, book.id)
      .then((download) => {
        if (!active) return;
        setDownloaded(download?.download_status === 'completed' && !!download.local_file_uri);
        setDownloadStatusError(false);
      })
      .catch((error: unknown) => {
        console.warn('Lokale luisterboekdownload controleren mislukt:', error);
        if (active) setDownloadStatusError(true);
      });
    return () => {
      active = false;
    };
  }, [accountId, book.id, book.localOnly, db]);

  const listen = () => {
    if (!allowed || permissionDisabled) return;
    setActiveAudiobook(child.id, book.id);
    router.push({ pathname: '/kind/[id]/luisteren', params: { id: child.id, bookId: book.id } });
  };

  const handleOfflineAction = () => {
    if (!book.localOnly && !downloaded) {
      if (!accountId) {
        notify('Downloaden niet mogelijk', 'Log eerst in om dit luisterboek te downloaden.');
        return;
      }
      setOfflineActionBusy(true);
      void downloadAudiobook(db, accountId, book.id)
        .then(() => setDownloaded(true))
        .catch((error: unknown) => {
          const detail = error instanceof Error ? error.message : 'Onbekende fout.';
          notify('Downloaden mislukt', `Het luisterboek kon niet worden gedownload. ${detail}`);
        })
        .finally(() => setOfflineActionBusy(false));
      return;
    }

    const localOnly = book.localOnly;
    confirm(
      localOnly ? 'Lokaal luisterboek verwijderen?' : 'Gedownloade versie verwijderen?',
      localOnly
        ? `Weet je zeker dat je "${book.title}" en de bestanden van dit toestel wilt verwijderen?`
        : `Weet je zeker dat je de offline download van "${book.title}" van dit toestel wilt verwijderen?`,
      () => {
        setOfflineActionBusy(true);
        const removal = localOnly ? deleteLocalAudiobook(book.id) : deleteDownloadedAudiobook(book.id);
        void removal
          .then(() => {
            if (!localOnly) setDownloaded(false);
          })
          .catch((error: unknown) => {
            const detail = error instanceof Error ? error.message : 'Onbekende fout.';
            notify('Verwijderen mislukt', `De lokale audiobestanden konden niet worden verwijderd. ${detail}`);
          })
          .finally(() => setOfflineActionBusy(false));
      },
      'Verwijderen',
    );
  };

  return (
    <View className="gap-3 rounded-3xl bg-plank-card p-3.5">
      <View className="flex-row items-center gap-4">
        <AudiobookCover book={book} className="h-[124px] w-[100px] rounded-[14px]" iconSize={34} />
        <View className="flex-1 items-start gap-2">
          <T size={20} weight="extra" color={plank.title}>
            {book.title}
          </T>
          <T size={13} color={plank.accent}>
            {book.localOnly ? `Alleen lokaal opgeslagen • van ${child.name}` : `${durationMinutes} min • van ${child.name}`}
          </T>
          <PillButton
            label={!allowed ? 'Niet toegestaan' : active ? 'Luister verder' : 'Luisteren'}
            icon="play-18"
            height={42}
            size={16}
            onPress={listen}
            disabled={!allowed || permissionDisabled}
          />
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: allowed, disabled: permissionDisabled }}
          accessibilityLabel={`${child.name} mag dit luisterboek ${allowed ? 'wel' : 'niet'} luisteren`}
          onPress={onTogglePermission}
          disabled={permissionDisabled}
          className="flex-1 flex-row items-center gap-2 rounded-2xl bg-plank-cardSoft px-3 py-2.5 active:opacity-80 disabled:opacity-50"
        >
          <View className={`h-5 w-5 items-center justify-center rounded border-2 ${allowed ? 'border-plank-accent bg-plank-accent' : 'border-plank-line bg-plank-card'}`}>
            {allowed && <Icon name="check" size={14} color="#FFFFFF" />}
          </View>
          <T size={13} weight="extra" color={plank.accent}>
            {allowed ? `${child.name} mag luisteren` : `${child.name} mag niet luisteren`}
          </T>
        </Pressable>
        <PillButton
          label={offlineActionBusy ? 'Bezig…' : book.localOnly || downloaded ? 'Verwijder' : 'Download'}
          variant={book.localOnly || downloaded ? 'danger' : 'secondary'}
          height={38}
          size={12}
          className="px-3"
          onPress={handleOfflineAction}
          disabled={offlineActionBusy}
        />
      </View>
      {downloadStatusError && !book.localOnly && (
        <T size={12} color="#B3261E">De downloadstatus kon niet worden gecontroleerd.</T>
      )}
      <View className="flex-row items-center gap-2">
        <Glyph name="headphones-15" />
        <T size={13} color={plank.accent} className="flex-1">
          {book.localOnly ? 'Alleen beschikbaar op dit toestel' : active ? 'Geselecteerd luisterboek' : `Compleet luisterboek · ${durationMinutes} min`}
        </T>
      </View>
    </View>
  );
}
