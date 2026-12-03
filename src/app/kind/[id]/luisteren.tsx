import { requestNotificationPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudiobookCover } from '@/components/AudiobookCover';
import { Glyph } from '@/components/Glyph';
import { PillButton, ProgressBar, RoundButton, T } from '@/components/plank';
import { clock } from '@/data/tijd';
import { getAudiobookDownload, getPlaybackPosition } from '@/db/audiobookStore';
import { useMovement } from '@/hooks/useMovement';
import { useStepCounter } from '@/hooks/useStepCounter';
import { useWakkerHouden } from '@/hooks/useWakkerHouden';
import {
  phaseAfterControlTap,
  phaseAfterPlayerChange,
  phaseAfterSteps,
  playerCommand,
  rememberStepGap,
  shouldAutoPause,
  stepIdleTimeoutMs,
  STEPS_TO_START,
  WalkPlaybackPhase,
} from '@/hooks/stepPlayback';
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
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const player = useAudioPlayer(source?.uri ?? null, { updateInterval: 1000 });
  const status = useAudioPlayerStatus(player);
  const preparedUri = useRef<string | null>(null);
  const lastListenedSecond = useRef(0);
  const lastSavedSecond = useRef(0);
  const listenedBuffer = useRef(0);
  const positionOverride = useRef<number | null>(null);
  const finishHandled = useRef(false);
  const observedPlaying = useRef(status.playing);
  const requestedPlaying = useRef(false);
  const [playbackPhase, setPlaybackPhaseState] = useState<WalkPlaybackPhase>('idle');
  const playbackPhaseRef = useRef<WalkPlaybackPhase>('idle');
  const pendingSteps = useRef(0);
  const lastStepAt = useRef<number | null>(null);
  const stepGaps = useRef<number[]>([]);
  const lastMovementAt = useRef<number | null>(null);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const setPlaybackPhase = useCallback((phase: WalkPlaybackPhase) => {
    playbackPhaseRef.current = phase;
    setPlaybackPhaseState(phase);
  }, []);
  const endLoop = useCallback(() => {
    pendingSteps.current = 0;
    lastStepAt.current = null;
    lastMovementAt.current = null;
    setPlaybackPhase('idle');
  }, [setPlaybackPhase]);
  // Met het scherm uit blijft de stappenteller alleen aan als de luisterloop loopt.
  const stepCounter = useStepCounter(
    !!childId && focused && (appIsActive || playbackPhase !== 'idle'),
    (delta) => {
      const phase = playbackPhaseRef.current;
      if (!childId || phase === 'idle' || delta <= 0) return;
      addSteps(childId, delta);
      const now = Date.now();
      const next = phaseAfterSteps(phase, pendingSteps.current, delta);
      pendingSteps.current = next.pendingSteps;
      if (lastStepAt.current !== null) {
        stepGaps.current = rememberStepGap(stepGaps.current, now - lastStepAt.current);
        if (__DEV__) {
          console.log(
            `Stappen +${delta}, ${now - lastStepAt.current} ms na de vorige melding (app: ${AppState.currentState}). ` +
              `Pauze na ${stepIdleTimeoutMs(Platform.OS, stepGaps.current)} ms zonder stappen.`,
          );
        }
      }
      lastStepAt.current = now;
      if (next.phase !== phase) setPlaybackPhase(next.phase);
    },
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppIsActive(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  // Op de iPhone: zolang de telefoon beweegt zoals bij lopen, pauzeert het boek niet, ook als de
  // stappenteller zijn volgende groepje stappen nog niet heeft gemeld.
  useMovement(focused && playbackPhase !== 'idle', () => {
    lastMovementAt.current = Date.now();
  });

  const checkAutoPause = useCallback(() => {
    const timeout = stepIdleTimeoutMs(Platform.OS, stepGaps.current);
    const now = Date.now();
    if (shouldAutoPause(playbackPhaseRef.current, lastStepAt.current, now, timeout, lastMovementAt.current)) {
      if (__DEV__ && lastStepAt.current !== null) {
        console.log(
          `Automatisch gepauzeerd: ${now - lastStepAt.current} ms geen stappen (grens ${timeout} ms), ` +
            `${lastMovementAt.current === null ? 'geen beweging gemeten' : `laatste beweging ${now - lastMovementAt.current} ms geleden`} ` +
            `(app: ${AppState.currentState}).`,
        );
      }
      setPlaybackPhase('autoPaused');
    }
  }, [setPlaybackPhase]);

  useEffect(() => {
    if (playbackPhase !== 'playing') return;
    const timer = setInterval(checkAutoPause, 250);
    return () => clearInterval(timer);
  }, [checkAutoPause, playbackPhase]);

  // Android zet timers stil met het scherm uit, dus dan vuurt de interval hierboven niet. De speler meldt
  // tijdens het afspelen wel elke seconde zijn positie: die melding is dan de klok voor de automatische pauze.
  useEffect(() => {
    checkAutoPause();
  }, [checkAutoPause, status.currentTime]);

  // Op de iPhone legt iOS de app stil zodra het geluid stopt. Speel stilte zolang de loop op stappen wacht.
  useWakkerHouden(playbackPhase === 'waiting' || playbackPhase === 'autoPaused');

  useEffect(() => {
    if (observedPlaying.current === status.playing) return;
    observedPlaying.current = status.playing;
    // De speler laadt meer audio (bij streamen); niemand tikte op pauze. Hij gaat daarna vanzelf verder.
    if (!status.playing && status.isBuffering) return;
    const phase = playbackPhaseRef.current;
    const next = phaseAfterPlayerChange(phase, status.playing, requestedPlaying.current);
    requestedPlaying.current = status.playing;
    if (next === phase) return;
    if (next === 'playing') lastStepAt.current = Date.now();
    setPlaybackPhase(next);
  }, [setPlaybackPhase, status.isBuffering, status.playing]);

  useEffect(() => {
    // De ref en niet de state: het effect hierboven kan de fase in deze render al hebben veranderd,
    // bijvoorbeeld na afspelen op het vergrendelscherm. Dan mag de speler niet meteen weer pauzeren.
    const command = playerCommand(playbackPhaseRef.current, focused && !loading && !error && status.isLoaded, status.playing);
    if (!command) return;
    requestedPlaying.current = command === 'play';
    if (command === 'play') player.play();
    else player.pause();
  }, [error, focused, loading, playbackPhase, player, status.isLoaded, status.playing]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch((e: unknown) => {
      console.warn('Audiomodus instellen mislukt:', e);
      setError('Het geluid kon niet worden gestart. Controleer de geluidsinstellingen van je toestel.');
    });
  }, []);

  useEffect(() => {
    if (!status.isLoaded || !['waiting', 'playing', 'autoPaused', 'manualPaused'].includes(playbackPhase)) {
      player.clearLockScreenControls();
      return;
    }
    try {
      player.setActiveForLockScreen(
        true,
        { title: source?.title ?? book?.title ?? 'StoryWalk', artist: 'StoryWalk' },
        { showSeekForward: true, showSeekBackward: true },
      );
    } catch (cause) {
      console.error('Bediening van het luisterboek op het vergrendelscherm kon niet worden gestart.', cause);
      setError('Bediening op het vergrendelscherm kon niet worden gestart.');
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
    if (!focused) {
      endLoop();
      player.pause();
      if (childId && bookCode) {
        setPlaybackPosition(childId, bookCode, Math.floor(player.currentTime));
      }
    }
  }, [bookCode, childId, focused, player, setPlaybackPosition, endLoop]);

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
      playbackPhaseRef.current = 'idle';
      pendingSteps.current = 0;
      lastStepAt.current = null;
      player.clearLockScreenControls();
      player.pause();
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
    if (!source || loading || error) return;
    if (Platform.OS === 'android') {
      try {
        const permission = await requestNotificationPermissionsAsync();
        setNotificationWarning(
          permission.granted ? null : 'Sta meldingen toe om de stappenteller op het vergrendelscherm te zien.',
        );
      } catch (cause) {
        console.error('Toestemming voor de stappentellermelding kon niet worden gevraagd.', cause);
        setNotificationWarning('De stappentellermelding kon niet worden ingeschakeld.');
      }
    }
    pendingSteps.current = 0;
    lastStepAt.current = null;
    lastMovementAt.current = null;
    setPlaybackPhase('waiting');
    if (source.expiresAt && Date.parse(source.expiresAt) <= Date.now()) {
      positionOverride.current = Math.floor(status.currentTime);
      setStartAt(positionOverride.current);
      persistPosition();
      setLoading(true);
      setError(null);
      setSource(null);
      setReload((value) => value + 1);
    }
  };

  const stopLoop = () => {
    endLoop();
    player.pause();
    persistPosition();
  };

  const togglePlayback = async () => {
    if (!source || loading || error) return;
    if (phaseAfterControlTap(playbackPhase) === 'waiting') {
      await startLoop();
      return;
    }
    stopLoop();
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

        <AudiobookCover
          book={book}
          className="h-[282px] w-[282px] rounded-[14px]"
          placeholderClassName="bg-plank-card"
          iconSize={48}
        />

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
                  ? 'Terug naar start'
                  : playbackPhase === 'playing'
                    ? 'Stop afspelen en terug naar start'
                    : 'Stop wachten op stappen'
            }
            onPress={togglePlayback}
            disabled={loading || !!error || stepCounter.status === 'checking' || stepCounter.status === 'idle'}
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
              {notificationWarning
                ? notificationWarning
                : stepCounter.status === 'checking'
                ? 'Stappenteller wordt gestart…'
                : stepCounter.status === 'denied'
                  ? 'Sta fysieke activiteit toe om stapjes te tellen'
                  : stepCounter.status === 'unavailable'
                    ? 'Stappenteller niet beschikbaar op dit toestel'
                    : stepCounter.status === 'error'
                      ? `Stappentellerfout: ${stepCounter.error ?? 'onbekende fout'}`
                      : playbackPhase === 'waiting'
                        ? `Loop om te starten · nog ${Math.max(0, STEPS_TO_START - pendingSteps.current)} stappen`
                        : playbackPhase === 'playing'
                          ? 'Loop door om het luisterboek af te spelen'
                          : playbackPhase === 'autoPaused'
                            ? 'Automatisch gepauzeerd · loop om verder te luisteren'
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
