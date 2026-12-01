import { requestNotificationPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { PillButton, ProgressBar, RoundButton, T } from '@/components/plank';
import { clock } from '@/data/tijd';
import { getAudiobookDownload, getPlaybackPosition } from '@/db/audiobookStore';
import { useStepCounter } from '@/hooks/useStepCounter';
import { phaseAfterControlTap, phaseAfterSteps, shouldAutoPause, shouldEndLoopOnAppState, STEPS_TO_START, STEP_IDLE_TIMEOUT_MS, WalkPlaybackPhase } from '@/hooks/stepPlayback';
import { downloadAudiobook, resolveAudiobookSource } from '@/state/audiobooks';
import { todayKey, useApp } from '@/state/AppState';
import { plank } from '@/theme';

const SKIP_SECONDS = 15;
const SAVE_INTERVAL_SECONDS = 5;

export default function Luisterboek() {
  const { id, bookId } = useLocalSearchParams<{ id: string; bookId?: string }>();
  const { accountId, addListened, addSteps, audiobooks, audiobooksLoading, getChild, setPlaybackPosition } = useApp();
  const focused = useIsFocused();
  const db = useSQLiteContext();
  const child = getChild(id);
  const childId = child?.id;
  const book = audiobooks.find((item) => item.id === (bookId || child?.activeStoryId));
  const bookCode = book?.id ?? '';
  const [source, setSource] = useState<{ uri: string; expiresAt: string | null; title: string; durationSeconds: number } | null>(null);
  const [startAt, setStartAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const player = useAudioPlayer(source?.uri ?? null, { updateInterval: 1000 });
  const status = useAudioPlayerStatus(player);
  const preparedUri = useRef<string | null>(null);
  const lastListenedSecond = useRef(0);
  const lastSavedSecond = useRef(0);
  const listenedBuffer = useRef(0);
  const positionOverride = useRef<number | null>(null);
  const finishHandled = useRef(false);
  const [playbackPhase, setPlaybackPhaseState] = useState<WalkPlaybackPhase>('idle');
  const playbackPhaseRef = useRef<WalkPlaybackPhase>('idle');
  const pendingSteps = useRef(0);
  const lastStepAt = useRef<number | null>(null);
  const loopSessionSequence = useRef(0);
  const [stepSessionId, setStepSessionId] = useState<string | null>(null);
  const startPending = useRef(false);
  const [startPermissionPending, setStartPermissionPending] = useState(false);
  const mounted = useRef(true);
  const lastObservedPlaying = useRef(status.playing);
  const externalPause = useRef(false);
  const externalResume = useRef(false);
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const setPlaybackPhase = useCallback((phase: WalkPlaybackPhase) => {
    playbackPhaseRef.current = phase;
    setPlaybackPhaseState(phase);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const endLoop = useCallback(() => {
    pendingSteps.current = 0;
    lastStepAt.current = null;
    setStepSessionId(null);
    externalPause.current = false;
    externalResume.current = false;
    setPlaybackPhase('idle');
  }, [setPlaybackPhase]);
  const stepCounter = useStepCounter(
    !!childId && focused && (Platform.OS === 'android' || appIsActive),
    (delta) => {
      const phase = playbackPhaseRef.current;
      if (!childId || phase === 'idle' || delta <= 0) return;
      addSteps(childId, delta);
      const now = Date.now();
      const next = phaseAfterSteps(phase, pendingSteps.current, delta);
      pendingSteps.current = next.pendingSteps;
      lastStepAt.current = now;
      if (next.phase !== phase) setPlaybackPhase(next.phase);
    },
    stepSessionId,
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const active = nextState === 'active';
      setAppIsActive(active);
      if (shouldEndLoopOnAppState(Platform.OS, nextState)) {
        endLoop();
        player.pause();
      }
    });
    return () => subscription.remove();
  }, [endLoop, player]);

  useEffect(() => {
    if (playbackPhase !== 'playing') return;
    const timer = setInterval(() => {
      if (shouldAutoPause(playbackPhaseRef.current, lastStepAt.current, Date.now())) {
        setPlaybackPhase('autoPaused');
      }
    }, Math.min(250, STEP_IDLE_TIMEOUT_MS));
    return () => clearInterval(timer);
  }, [playbackPhase, setPlaybackPhase]);

  useEffect(() => {
    const wasPlaying = lastObservedPlaying.current;
    lastObservedPlaying.current = status.playing;
    if (Platform.OS !== 'android') return;

    const phase = playbackPhaseRef.current;
    if (phase === 'playing' && wasPlaying && !status.playing) {
      externalPause.current = true;
      externalResume.current = false;
      setPlaybackPhase('manualPaused');
    } else if ((phase === 'manualPaused' || phase === 'autoPaused') && !wasPlaying && status.playing) {
      externalPause.current = false;
      externalResume.current = true;
      lastStepAt.current = Date.now();
      setPlaybackPhase('playing');
    }
  }, [setPlaybackPhase, status.playing]);

  useEffect(() => {
    const canPlayInBackground = Platform.OS === 'android';
    if (playbackPhase === 'playing') externalResume.current = false;
    if (
      playbackPhase === 'playing' &&
      focused &&
      (appIsActive || canPlayInBackground) &&
      !loading &&
      !error &&
      status.isLoaded
    ) {
      if (!status.playing && !externalPause.current) player.play();
    } else if (status.playing) {
      const externalResumePending =
        Platform.OS === 'android' &&
        externalResume.current &&
        (playbackPhase === 'manualPaused' || playbackPhase === 'autoPaused');
      if (!externalResumePending) player.pause();
    }
  }, [appIsActive, error, focused, loading, playbackPhase, player, status.isLoaded, status.playing]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: Platform.OS === 'android',
      interruptionMode: Platform.OS === 'android' ? 'doNotMix' : 'mixWithOthers',
    }).catch((e: unknown) => {
      console.warn('Audiomodus instellen mislukt:', e);
      setError('Het geluid kon niet worden gestart. Controleer de geluidsinstellingen van je toestel.');
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const active =
      status.isLoaded &&
      (playbackPhase === 'playing' || playbackPhase === 'autoPaused' || playbackPhase === 'manualPaused');
    try {
      if (active) {
        player.setActiveForLockScreen(
          true,
          { title: source?.title ?? book?.title ?? 'StoryWalk', artist: 'StoryWalk' },
          { showSeekForward: true, showSeekBackward: true },
        );
      } else {
        player.clearLockScreenControls();
      }
    } catch (cause) {
      console.error('De bediening op het vergrendelscherm kon niet worden gestart.', cause);
      setError('De bediening van het luisterboek op het vergrendelscherm kon niet worden gestart.');
    }
  }, [book?.title, playbackPhase, player, source?.title, status.isLoaded]);

  useEffect(() => {
    if (!child || !accountId) return;
    if (!book) {
      if (!audiobooksLoading) {
        setError('Dit luisterboek staat niet meer in de catalogus.');
        setLoading(false);
      }
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setSource(null);
    preparedUri.current = null;
    (async () => {
      const saved = await getPlaybackPosition(db, child.id, bookCode);
      const previousDownload = await getAudiobookDownload(db, accountId, bookCode);
      let hasDownload = false;
      if (previousDownload?.local_file_uri) {
        const info = await FileSystem.getInfoAsync(previousDownload.local_file_uri);
        hasDownload = info.exists && (info.size === undefined || info.size > 0);
      }
      if (!active) return;
      const position = positionOverride.current ?? saved?.position_seconds ?? 0;
      positionOverride.current = null;
      setStartAt(position);
      lastListenedSecond.current = position;
      lastSavedSecond.current = position;
      setDownloaded(hasDownload);
      const resolved = await resolveAudiobookSource(db, accountId, bookCode);
      if (!active) return;
      setSource({
        uri: resolved.uri,
        expiresAt: resolved.expiresAt,
        title: resolved.metadata?.title ?? book.title,
        durationSeconds: resolved.metadata?.durationSeconds ?? 0,
      });
      finishHandled.current = false;
    })().catch((e: unknown) => {
      if (!active) return;
      console.warn('Audioboek voorbereiden mislukt:', e);
      setError(e instanceof Error ? e.message : 'Het audioboek kon niet worden geopend.');
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [accountId, audiobooksLoading, book, bookCode, child?.id, db, id, reload]);

  useEffect(() => {
    if (!source || !status.isLoaded || !focused || preparedUri.current === source.uri) return;
    let active = true;
    preparedUri.current = source.uri;
    player.seekTo(Math.min(startAt, status.duration || startAt)).then(() => {
      if (!active) return;
      setLoading(false);
    }).catch((e: unknown) => {
      if (!active) return;
      console.warn('Audioboekpositie herstellen mislukt:', e);
      setError('De luisterpositie kon niet worden hersteld.');
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [focused, player, source, startAt, status.duration, status.isLoaded]);

  useEffect(() => {
    if (!focused || shouldEndLoopOnAppState(Platform.OS, appIsActive ? 'active' : 'background')) {
      endLoop();
      player.pause();
      if (childId && bookCode) {
        setPlaybackPosition(childId, bookCode, Math.floor(player.currentTime));
      }
    } else if (!appIsActive && Platform.OS === 'android' && childId && bookCode) {
      setPlaybackPosition(childId, bookCode, Math.floor(player.currentTime));
    }
  }, [appIsActive, bookCode, childId, focused, player, setPlaybackPosition, endLoop]);

  useEffect(() => {
    if (!childId || !bookCode || !status.isLoaded) return;
    const second = Math.floor(status.currentTime);
    const delta = second - lastListenedSecond.current;
    if (status.playing && delta > 0 && delta <= 2) {
      listenedBuffer.current += delta;
      if (listenedBuffer.current >= 10) {
        addListened(childId, listenedBuffer.current);
        listenedBuffer.current = 0;
      }
    } else if (!status.playing && listenedBuffer.current > 0) {
      addListened(childId, listenedBuffer.current);
      listenedBuffer.current = 0;
    }
    lastListenedSecond.current = second;
    if (second - lastSavedSecond.current >= SAVE_INTERVAL_SECONDS) {
      lastSavedSecond.current = second;
      setPlaybackPosition(childId, bookCode, second);
    }
  }, [addListened, bookCode, childId, setPlaybackPosition, status.currentTime, status.isLoaded, status.playing]);

  useEffect(() => {
    if (!status.didJustFinish || !childId || !bookCode) return;
    if (finishHandled.current) return;
    finishHandled.current = true;
    endLoop();
    player.pause();
    void player.seekTo(0);
    setPlaybackPosition(childId, bookCode, 0);
    lastListenedSecond.current = 0;
    lastSavedSecond.current = 0;
  }, [bookCode, childId, endLoop, player, setPlaybackPosition, status.didJustFinish]);

  useEffect(() => {
    if (!status.error) return;
    endLoop();
    setError('Het luisterboek kon niet worden afgespeeld. Controleer je verbinding en probeer het opnieuw.');
    setLoading(false);
  }, [endLoop, status.error]);

  useEffect(
    () => () => {
      mounted.current = false;
      playbackPhaseRef.current = 'idle';
      pendingSteps.current = 0;
      lastStepAt.current = null;
      externalPause.current = false;
      externalResume.current = false;
      externalResume.current = false;
      player.pause();
      player.clearLockScreenControls();
      if (childId && bookCode) {
        setPlaybackPosition(childId, bookCode, Math.floor(player.currentTime));
        if (listenedBuffer.current > 0) {
          addListened(childId, listenedBuffer.current);
          listenedBuffer.current = 0;
        }
      }
    },
    [addListened, bookCode, childId, player, setPlaybackPosition],
  );

  if (!child) return <Redirect href="/kind" />;
  if (!book) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-plank-paper px-6">
        <T size={16} color={plank.title} center>
          {audiobooksLoading ? 'De luisterboeken worden geladen…' : 'Dit luisterboek staat niet meer in de catalogus.'}
        </T>
        <PillButton label="Terug" variant="secondary" height={44} size={15} onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const duration = status.duration || source?.durationSeconds || 0;
  const elapsed = Math.min(duration, status.currentTime);
  const stepsToday = child.days[todayKey()] ?? 0;

  function persistPosition() {
    if (!child) return;
    const second = Math.max(0, Math.floor(player.currentTime));
    lastSavedSecond.current = second;
    setPlaybackPosition(child.id, bookCode, second);
  }

  const startLoop = async () => {
    if (!source || loading || error || startPending.current) return;
    startPending.current = true;
    pendingSteps.current = 0;
    lastStepAt.current = null;
    externalPause.current = false;
    externalResume.current = false;
    setStepSessionId(null);
    setPlaybackPhase('waiting');
    setStartPermissionPending(true);
    try {
      if (Platform.OS === 'android') {
        try {
          const permission = await requestNotificationPermissionsAsync();
          if (!mounted.current) return;
          setNotificationWarning(
            permission.granted
              ? null
              : 'Meldingen staan uit; bediening op het vergrendelscherm kan ontbreken.',
          );
        } catch (cause) {
          console.warn('Toestemming voor afspeelmeldingen kon niet worden gevraagd.', cause);
          if (mounted.current) {
            setNotificationWarning('Afspeelmeldingen konden niet worden ingesteld.');
          }
        }
      }
      if (!mounted.current || playbackPhaseRef.current !== 'waiting') return;
      setStepSessionId(`${Date.now()}-${++loopSessionSequence.current}`);
      if (source.expiresAt && Date.parse(source.expiresAt) <= Date.now()) {
        positionOverride.current = Math.floor(status.currentTime);
        setStartAt(positionOverride.current);
        persistPosition();
        setLoading(true);
        setError(null);
        setSource(null);
        setReload((value) => value + 1);
      }
    } finally {
      startPending.current = false;
      if (mounted.current) setStartPermissionPending(false);
    }
  };

  const stopLoop = () => {
    endLoop();
    player.pause();
    persistPosition();
  };

  const togglePlayback = () => {
    if (!source || loading || error) return;
    const nextPhase = phaseAfterControlTap(playbackPhaseRef.current);
    if (nextPhase === 'waiting') {
      void startLoop();
    } else if (nextPhase === 'idle') {
      stopLoop();
    } else {
      if (nextPhase === 'playing') lastStepAt.current = Date.now();
      externalPause.current = false;
      setPlaybackPhase(nextPhase);
    }
  };

  const skip = (delta: number) => {
    if (!status.isLoaded || !child) return;
    const target = Math.max(0, Math.min(duration, Math.floor(status.currentTime + delta)));
    void player.seekTo(target).then(() => {
      lastListenedSecond.current = target;
      lastSavedSecond.current = target;
      setPlaybackPosition(child.id, bookCode, target);
    }).catch((e: unknown) => {
      console.warn('Audioboekpositie wijzigen mislukt:', e);
      setError('De luisterpositie kon niet worden gewijzigd.');
    });
  };

  const retry = () => {
    positionOverride.current = Math.floor(status.currentTime);
    setStartAt(positionOverride.current);
    endLoop();
    setError(null);
    setLoading(true);
    setSource(null);
    setReload((value) => value + 1);
  };

  const download = async () => {
    if (!accountId || downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const position = Math.floor(status.currentTime);
      await downloadAudiobook(db, accountId, bookCode);
      setDownloaded(true);
      positionOverride.current = position;
      setStartAt(position);
      setLoading(true);
      setSource(null);
      setReload((value) => value + 1);
    } catch (e) {
      console.warn('Audioboek downloaden mislukt:', e);
      setError(e instanceof Error ? e.message : 'Het audioboek kon niet worden gedownload.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="flex-grow items-center gap-5 px-6 pt-2.5 pb-4">
        <View className="self-stretch flex-row items-center justify-between">
          <RoundButton
            label="Speler sluiten"
            onPress={() => {
              stopLoop();
              router.back();
            }}
          >
            <Glyph name="chevron-down-24" />
          </RoundButton>
          <T size={14} weight="extra" color={plank.accent}>
            Luisterboek
          </T>
          <View className="w-11" />
        </View>

        {book.coverImagePath?.startsWith('http') ? (
          <Image source={{ uri: book.coverImagePath }} className="h-[282px] w-[282px] rounded-[14px]" contentFit="cover" accessibilityLabel={book.title} />
        ) : (
          <View className="h-[282px] w-[282px] items-center justify-center rounded-[14px] bg-plank-card">
            <Glyph name="book-open-22" size={48} />
          </View>
        )}

        <View className="self-stretch gap-1.5">
          <T size={27} weight="extra" color={plank.title} center>
            {source?.title ?? book.title}
          </T>
          <T size={16} center>
            Eén compleet luisterboek
          </T>
        </View>

        <View className="self-stretch gap-2" accessible accessibilityLabel={`${clock(elapsed)} van ${clock(duration)}`}>
          <ProgressBar value={duration > 0 ? elapsed / duration : 0} height={9} />
          <View className="flex-row justify-between">
            <T size={14} weight="extra" color={plank.accent}>
              {clock(elapsed)}
            </T>
            <T size={14} weight="semi">
              {clock(duration)}
            </T>
          </View>
        </View>

        <View className="flex-row items-center justify-center gap-6">
          <SkipButton label={`${SKIP_SECONDS} seconden terug`} icon="rotate-ccw-30" onPress={() => skip(-SKIP_SECONDS)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              playbackPhase === 'idle'
                ? 'Start, wacht op drie stappen'
                : playbackPhase === 'waiting'
                  ? 'Stop wachten op stappen'
                  : playbackPhase === 'playing'
                    ? 'Pauzeer afspelen'
                    : playbackPhase === 'manualPaused'
                      ? 'Hervat afspelen'
                      : 'Stop afspelen en terug naar start'
            }
            onPress={togglePlayback}
            disabled={loading || !!error || stepCounter.status === 'checking'}
            className={`h-[86px] w-[86px] items-center justify-center rounded-full active:opacity-[0.85] ${playbackPhase === 'playing' ? 'border border-plank-accent bg-plank-card' : 'bg-plank-accent'}`}
          >
            {playbackPhase === 'playing' ? (
              <Glyph name="book-open-22" size={38} />
            ) : playbackPhase === 'waiting' || playbackPhase === 'autoPaused' ? (
              <Glyph name="pause-36" />
            ) : (
              <Glyph name="play-24" size={36} />
            )}
          </Pressable>
          <SkipButton label={`${SKIP_SECONDS} seconden vooruit`} icon="rotate-cw-30" onPress={() => skip(SKIP_SECONDS)} />
        </View>

        {loading && <T size={14}>Het luisterboek wordt klaargezet…</T>}
        {error && (
          <View className="self-stretch items-center gap-2">
            <T size={14} color="#B3261E" accessibilityRole="alert">
              {error}
            </T>
            <PillButton label="Opnieuw proberen" variant="secondary" height={42} size={15} onPress={retry} />
          </View>
        )}
        {notificationWarning && <T size={12} color="#8A5A00" center>{notificationWarning}</T>}

        <PillButton
          label={downloading ? 'Downloaden…' : downloaded ? 'Opgeslagen voor offline luisteren' : 'Bewaar voor offline luisteren'}
          variant="secondary"
          height={46}
          size={15}
          onPress={download}
          disabled={downloading || downloaded || !accountId}
          className="border border-plank-line"
        />

        <View className="mt-auto self-stretch flex-row items-center gap-3 rounded-3xl bg-plank-card p-[17px]">
          <Glyph name="footprints-28" />
          <View className="flex-1 gap-0.5">
            <T size={20} weight="extra" color={plank.title}>
              {stepsToday} stappen
            </T>
            <T size={13} color={plank.accent}>
              {stepCounter.status === 'checking'
                ? 'Stappenteller wordt gestart…'
                : stepCounter.status === 'denied'
                  ? 'Sta fysieke activiteit toe om stapjes te tellen'
                  : stepCounter.status === 'unavailable'
                    ? 'Stappenteller niet beschikbaar op dit toestel'
                    : stepCounter.status === 'error'
                      ? `Stappentellerfout: ${stepCounter.error ?? 'onbekende fout'}`
                      : startPermissionPending
                        ? 'Toestemming voor meldingen controleren…'
                        : playbackPhase === 'waiting'
                          ? `Loop om te starten · nog ${Math.max(0, STEPS_TO_START - pendingSteps.current)} stappen`
                          : playbackPhase === 'playing'
                            ? 'Loop door om het luisterboek af te spelen'
                            : playbackPhase === 'autoPaused'
                              ? 'Automatisch gepauzeerd · loop om verder te luisteren'
                              : playbackPhase === 'manualPaused'
                                ? 'Handmatig gepauzeerd · tik op afspelen om verder te luisteren'
                                : `Tik op afspelen en zet ${STEPS_TO_START} stappen · doel ${child.settings.dailyGoal}`}
            </T>
          </View>
          <Glyph name="pip" size={42} />
        </View>
      </ScrollView>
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
