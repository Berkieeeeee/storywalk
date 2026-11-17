import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, View } from 'react-native';
import { DAYS_SHORT, longDate } from '@/data/datum';
import { chapterStart, clock, listenTime, stories, storySeconds } from '@/data/stories';
import { Child, progressFor, todayKey, useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { PIN_LENGTH, PinDots, PinPad, useWaitSeconds, waitMessage } from './PinPad';
import { RoundButton, SettingLink, T } from './plank';
import { Avatar, CircleButton } from './ui';

/** Melding met alleen een OK-knop, bijvoorbeeld als opslaan niet lukt. */
export function notify(title: string, message: string) {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line no-alert
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

/** Vraag om bevestiging; `yes` is de tekst op de knop die doorgaat. */
export function confirm(title: string, message: string, onYes: () => void, yes = 'Ja') {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line no-alert
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Annuleren', style: 'cancel' },
    { text: yes, style: 'destructive', onPress: onYes },
  ]);
}

/** Kop voor de ouderschermen onder het overzicht, met een terugknop. */
export function ParentHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View className="flex-row items-center gap-3.5">
      <RoundButton label="Terug" size={44} bg={plank.card} onPress={() => router.back()}>
        <Icon name="back" size={22} color={plank.accent} />
      </RoundButton>
      <View className="flex-1 gap-0.5">
        <T size={24} weight="extra" color={plank.title}>
          {title}
        </T>
        {subtitle ? <T size={12}>{subtitle}</T> : null}
      </View>
    </View>
  );
}

/**
 * Pincode invullen voordat de ouderomgeving opengaat. Na te veel foute pogingen volgt een wachttijd;
 * die telt AppState bij (verifyPin) en blijft staan als je dit scherm verlaat of de app afsluit.
 */
export function ParentGate({ onBack }: { onBack?: () => void }) {
  const { verifyPin, setParentUnlocked, pinLockedUntil } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const wait = useWaitSeconds(pinLockedUntil);
  const locked = wait > 0;

  const onChange = async (v: string) => {
    if (locked) return;
    setError(false);
    setPin(v);
    if (v.length < PIN_LENGTH) return;
    if (await verifyPin(v)) {
      setPin('');
      setParentUnlocked(true);
      return;
    }
    setError(true);
    setTimeout(() => setPin(''), 600);
  };

  return (
    <View className="flex-1 gap-[22px] px-7 pt-3 pb-5">
      {onBack ? <CircleButton icon="back" label="Terug" onPress={onBack} /> : <View className="h-2" />}
      <View className="items-center gap-2.5">
        <View className="h-[84px] w-[84px] items-center justify-center rounded-full bg-plank-peach">
          <Glyph name="lock-22" size={34} />
        </View>
        <T size={26} weight="extra" color={plank.title}>
          Ouderomgeving
        </T>
        <T size={15} color={error || locked ? '#B3261E' : plank.text} center accessibilityRole={error || locked ? 'alert' : undefined}>
          {locked ? waitMessage(wait) : error ? 'Die pincode klopt niet' : 'Vul je pincode in'}
        </T>
      </View>
      <PinDots length={pin.length} error={error} />
      <Pressable accessibilityRole="button" onPress={() => router.push('/pincode-vergeten')} className="h-10 items-center justify-center self-center px-4">
        <T size={15} weight="extra" color={plank.accent}>
          Pincode vergeten?
        </T>
      </Pressable>
      <View className="mt-auto">
        <PinPad value={pin} onChange={onChange} />
      </View>
    </View>
  );
}

/** Kop van de ouder-tabs. Het figuurtje rechts is het kind dat je bekijkt; tik erop om te wisselen. */
export function ChildHeader({ overline, title, subtitle, size = 30 }: { overline?: string; title: string; subtitle?: string; size?: number }) {
  const { state } = useApp();
  const { child, setChildId } = useParentChild();
  const [picking, setPicking] = useState(false);
  const canPick = state.children.length > 1;

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1 gap-[3px]">
          {overline ? <T size={14}>{overline}</T> : null}
          <T size={size} weight="extra" color={plank.title}>
            {title}
          </T>
          {subtitle ? <T size={14}>{subtitle}</T> : null}
        </View>
        {child && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={canPick ? `${child.name}, ander kind kiezen` : child.name}
            disabled={!canPick}
            onPress={() => setPicking((v) => !v)}
            className="items-center gap-0.5"
          >
            <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-plank-peach">
              <Avatar avatar={child.avatar} size={46} />
            </View>
            <View className="flex-row items-center gap-0.5">
              <T size={12} weight="extra" color={plank.accent}>
                {child.name}
              </T>
              {canPick && (
                // Altijd een rotate-klasse, ook dicht: rotate-180 zet een CSS-variabele, en een View die die
                // pas na de eerste weergave krijgt, bouwt NativeWind om. In de ontwikkelversie loopt de app daarop vast.
                <View className={picking ? 'rotate-180' : 'rotate-0'}>
                  <Glyph name="chevron-down-20" size={14} />
                </View>
              )}
            </View>
          </Pressable>
        )}
      </View>
      {picking && child && (
        <ChildList
          current={child.id}
          onPick={(id) => {
            setChildId(id);
            setPicking(false);
          }}
        />
      )}
    </View>
  );
}

/** Melding in de ouderomgeving zolang er geen kind is. */
export function NoChild() {
  return (
    <View className="gap-2 rounded-3xl bg-plank-card p-4">
      <T size={16} weight="extra" color={plank.title}>
        Er is nog geen kind
      </T>
      <T size={13}>Voeg een kind toe om stapjes en verhalen bij te houden.</T>
      <SettingLink icon="user-round-21" title="Kind toevoegen" hint="Naam en figuurtje" onPress={() => router.push('/ouder/kind')} />
    </View>
  );
}

/** Lijstje om een ander kind te kiezen, onder de kop van een ouderscherm. */
export function ChildList({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const { state } = useApp();
  return (
    <View className="rounded-3xl border border-plank-line bg-plank-cardSoft px-[15px]">
      {state.children.map((c, i) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={c.name}
          accessibilityState={{ selected: c.id === current }}
          onPress={() => onPick(c.id)}
          className={`flex-row items-center gap-[11px] py-2.5 ${i === 0 ? '' : 'border-t border-plank-line'}`}
        >
          <Avatar avatar={c.avatar} size={30} />
          <T size={15} weight={c.id === current ? 'extra' : 'semi'} color={c.id === current ? plank.title : plank.text}>
            {c.name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

const TOEZICHT_HINT = 'Oudercode, luistertijd, uitloggen en account verwijderen';

/** Overzicht voor ouders: stapjes, luistertijd, dagdoel en instellingen per kind. */
export function ParentDashboard({ child, onPickChild, onLock }: { child: Child | undefined; onPickChild: (id: string) => void; onLock: () => void }) {
  const { state, updateSettings } = useApp();
  const [picking, setPicking] = useState(false);

  return (
    <ScrollView contentContainerClassName="gap-4 px-6 pt-3 pb-6">
      <View className="flex-row items-center justify-between">
        <View className="flex-1 gap-[3px]">
          <T size={26} weight="extra" color={plank.title}>
            Ouderomgeving
          </T>
          <T size={12}>Beveiligd met je oudercode</T>
        </View>
        <RoundButton label="Ouderomgeving vergrendelen" onPress={onLock} size={42} bg={plank.card}>
          <Glyph name="lock-20" />
        </RoundButton>
      </View>

      {child ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${child.name}, ander kind kiezen`}
            disabled={state.children.length < 2}
            onPress={() => setPicking((v) => !v)}
            className="flex-row items-center gap-[11px]"
          >
            <Avatar avatar={child.avatar} size={37} />
            <View className="flex-1 gap-px">
              <T size={17} weight="extra" color={plank.title}>
                {child.name}
              </T>
              <T size={12}>Vandaag, {longDate()}</T>
            </View>
            {state.children.length > 1 && (
              // Altijd een rotate-klasse, zie ChildHeader.
              <View className={picking ? 'rotate-180' : 'rotate-0'}>
                <Glyph name="chevron-down-20" />
              </View>
            )}
          </Pressable>

          {picking && (
            <ChildList
              current={child.id}
              onPick={(id) => {
                onPickChild(id);
                setPicking(false);
              }}
            />
          )}

          <TodayCards child={child} />
          <WeekChart child={child} />
          <GoalCard child={child} onChange={(dailyGoal) => updateSettings(child.id, { dailyGoal })} />

          <View className="rounded-3xl border border-plank-line bg-plank-cardSoft px-[15px]">
            <SettingLink
              icon="user-round-21"
              title="Kindaccount beheren"
              hint={`${child.name} · profiel, opdrachten en verwijderen`}
              onPress={() => router.push({ pathname: '/ouder/kind', params: { id: child.id } })}
            />
            <View className="h-px bg-plank-line" />
            <SettingLink icon="shield-check-21" title="Ouderlijk toezicht" hint={TOEZICHT_HINT} onPress={() => router.push('/ouder/toezicht')} />
          </View>
        </>
      ) : (
        <View className="gap-2 rounded-3xl bg-plank-card p-4">
          <T size={16} weight="extra" color={plank.title}>
            Er is nog geen kind
          </T>
          <T size={13}>Voeg een kind toe om stapjes en verhalen bij te houden.</T>
          <SettingLink icon="user-round-21" title="Kind toevoegen" hint="Naam en figuurtje" onPress={() => router.push('/ouder/kind')} />
          <View className="h-px bg-plank-line" />
          <SettingLink icon="shield-check-21" title="Ouderlijk toezicht" hint={TOEZICHT_HINT} onPress={() => router.push('/ouder/toezicht')} />
        </View>
      )}
    </ScrollView>
  );
}

function TodayCards({ child }: { child: Child }) {
  const today = child.days[todayKey()] ?? 0;
  const goal = child.settings.dailyGoal;
  const listened = child.listened[todayKey()] ?? 0;
  const story = stories.find((s) => s.id === child.activeStoryId) ?? stories[0];
  const p = progressFor(child, story.id);
  const total = storySeconds(story);
  const position = p.done ? total : chapterStart(story, p.chapter);

  return (
    <View className="flex-row gap-3">
      <Metric icon="footprints-17" label="Stappen" value={`${today} / ${goal}`} hint={today >= goal ? 'Dagdoel behaald' : `Nog ${goal - today} te gaan`} />
      <Metric icon="headphones-17" label="Geluisterd" value={listenTime(listened)} hint={`${story.title} · ${clock(position)} van ${clock(total)}`} />
    </View>
  );
}

function Metric({ icon, label, value, hint }: { icon: 'footprints-17' | 'headphones-17'; label: string; value: string; hint: string }) {
  return (
    <View className="flex-1 gap-[5px] rounded-[14px] border border-plank-line bg-plank-cardSoft p-3.5">
      <View className="flex-row items-center gap-1.5">
        <Glyph name={icon} />
        <T size={13} weight="bold">
          {label}
        </T>
      </View>
      <T size={25} weight="extra" color={plank.title} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
      <T size={12} numberOfLines={2}>
        {hint}
      </T>
    </View>
  );
}

function WeekChart({ child }: { child: Child }) {
  const week = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return { label: DAYS_SHORT[d.getDay()], steps: child.days[todayKey(d)] ?? 0, isToday: i === 6 };
  });
  const max = Math.max(child.settings.dailyGoal, ...week.map((w) => w.steps));

  return (
    <View className="gap-2.5 rounded-3xl border border-plank-line bg-plank-cardSoft p-[15px]">
      <View className="flex-row items-baseline justify-between">
        <T size={15} weight="extra" color={plank.title}>
          Stapjes deze week
        </T>
        <T size={12}>Afgelopen 7 dagen</T>
      </View>
      <View className="flex-row items-end gap-[13px]" accessibilityLabel={week.map((w) => `${w.label} ${w.steps} stapjes`).join(', ')}>
        {week.map((w, i) => (
          <View key={i} className="flex-1 items-center justify-end gap-1 h-[93px]">
            <T size={10} weight={w.isToday ? 'extra' : 'semi'} leading={1.35}>
              {w.steps}
            </T>
            <View className="w-[23px] rounded-md bg-plank-accent" style={{ height: w.steps > 0 ? Math.max(4, (w.steps / max) * 50) : 2 }} />
            <T size={11} weight={w.isToday ? 'extra' : 'medium'} leading={1.35}>
              {w.label}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

function GoalCard({ child, onChange }: { child: Child; onChange: (goal: number) => void }) {
  const goal = child.settings.dailyGoal;
  return (
    <View className="gap-[9px] rounded-3xl bg-plank-card p-4">
      <View className="flex-row items-center justify-between">
        <View className="gap-[3px]">
          <T size={16} weight="extra" color={plank.title}>
            Dagdoel stappen
          </T>
          <T size={12} color={plank.accent}>
            Jij bepaalt het tempo
          </T>
        </View>
        <View className="flex-row items-center gap-2.5">
          <RoundButton label="Dagdoel verlagen" size={30} onPress={() => onChange(Math.max(100, goal - 50))}>
            <Glyph name="minus-17" />
          </RoundButton>
          <T size={20} weight="black" color={plank.accent} className="min-w-12 text-center">
            {goal}
          </T>
          <RoundButton label="Dagdoel verhogen" size={30} onPress={() => onChange(Math.min(5000, goal + 50))}>
            <Glyph name="plus-17" />
          </RoundButton>
        </View>
      </View>
      <T size={12} color={plank.accent}>
        Pas aan op wat vandaag prettig voelt. Pauzeren mag altijd; verhalen blijven beschikbaar.
      </T>
    </View>
  );
}
