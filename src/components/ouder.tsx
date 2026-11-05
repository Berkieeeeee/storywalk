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
import { PIN_LENGTH, PinDots, PinPad } from './PinPad';
import { RoundButton, SettingLink, T } from './plank';
import { Avatar, CircleButton } from './ui';

export function confirm(title: string, message: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line no-alert
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Annuleren', style: 'cancel' },
    { text: 'Ja', style: 'destructive', onPress: onYes },
  ]);
}

/** Kop voor de ouderschermen onder het overzicht, met een terugknop. */
export function ParentHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <RoundButton label="Terug" size={44} bg={plank.card} onPress={() => router.back()}>
        <Icon name="back" size={22} color={plank.accent} />
      </RoundButton>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={24} weight="extra" color={plank.title}>
          {title}
        </T>
        {subtitle ? <T size={12}>{subtitle}</T> : null}
      </View>
    </View>
  );
}

/** Pincode invullen voordat de ouderomgeving opengaat. */
export function ParentGate({ onBack }: { onBack?: () => void }) {
  const { verifyPin, setParentUnlocked } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);

  const locked = Date.now() < lockedUntil;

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
    const next = tries + 1;
    setTries(next);
    if (next >= 5) {
      setLockedUntil(Date.now() + 30_000);
      setTries(0);
    }
    setTimeout(() => setPin(''), 600);
  };

  return (
    <View style={{ flex: 1, paddingHorizontal: 28, paddingTop: 12, paddingBottom: 20, gap: 22 }}>
      {onBack ? <CircleButton icon="back" label="Terug" onPress={onBack} /> : <View style={{ height: 8 }} />}
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: plank.peach, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="lock-22" size={34} />
        </View>
        <T size={26} weight="extra" color={plank.title}>
          Ouderomgeving
        </T>
        <T size={15} color={error ? '#B3261E' : plank.text} center>
          {locked ? 'Te vaak geprobeerd. Wacht 30 seconden.' : error ? 'Die pincode klopt niet' : 'Vul je pincode in'}
        </T>
      </View>
      <PinDots length={pin.length} error={error} />
      <View style={{ marginTop: 'auto' }}>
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
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ gap: 3, flex: 1 }}>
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
            style={{ alignItems: 'center', gap: 2 }}
          >
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: plank.peach, alignItems: 'center', justifyContent: 'center' }}>
              <Avatar avatar={child.avatar} size={46} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <T size={12} weight="extra" color={plank.accent}>
                {child.name}
              </T>
              {canPick && (
                <View style={{ transform: [{ rotate: picking ? '180deg' : '0deg' }] }}>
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
    <View style={{ borderRadius: 24, backgroundColor: plank.card, padding: 16, gap: 8 }}>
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
    <View style={{ borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft, paddingHorizontal: 15 }}>
      {state.children.map((c, i) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={c.name}
          accessibilityState={{ selected: c.id === current }}
          onPress={() => onPick(c.id)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: plank.line }}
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

/** Overzicht voor ouders: stapjes, luistertijd, dagdoel en instellingen per kind. */
export function ParentDashboard({ child, onPickChild, onLock }: { child: Child | undefined; onPickChild: (id: string) => void; onLock: () => void }) {
  const { state, updateSettings } = useApp();
  const [picking, setPicking] = useState(false);

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 3, flex: 1 }}>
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
            style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}
          >
            <Avatar avatar={child.avatar} size={37} />
            <View style={{ flex: 1, gap: 1 }}>
              <T size={17} weight="extra" color={plank.title}>
                {child.name}
              </T>
              <T size={12}>Vandaag, {longDate()}</T>
            </View>
            {state.children.length > 1 && (
              <View style={{ transform: [{ rotate: picking ? '180deg' : '0deg' }] }}>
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

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft, paddingHorizontal: 15 }}>
            <SettingLink
              icon="user-round-21"
              title="Kindaccount beheren"
              hint={`${child.name} · profiel en stapmeter`}
              onPress={() => router.push({ pathname: '/ouder/kind', params: { id: child.id } })}
            />
            <View style={{ height: 1, backgroundColor: plank.line }} />
            <SettingLink icon="shield-check-21" title="Ouderlijk toezicht" hint="Oudercode, luistertijd en privacy" onPress={() => router.push('/ouder/toezicht')} />
          </View>
        </>
      ) : (
        <View style={{ borderRadius: 24, backgroundColor: plank.card, padding: 16, gap: 8 }}>
          <T size={16} weight="extra" color={plank.title}>
            Er is nog geen kind
          </T>
          <T size={13}>Voeg een kind toe om stapjes en verhalen bij te houden.</T>
          <SettingLink icon="user-round-21" title="Kind toevoegen" hint="Naam en figuurtje" onPress={() => router.push('/ouder/kind')} />
          <View style={{ height: 1, backgroundColor: plank.line }} />
          <SettingLink icon="shield-check-21" title="Ouderlijk toezicht" hint="Oudercode, luistertijd en privacy" onPress={() => router.push('/ouder/toezicht')} />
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
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Metric icon="footprints-17" label="Stappen" value={`${today} / ${goal}`} hint={today >= goal ? 'Dagdoel behaald' : `Nog ${goal - today} te gaan`} />
      <Metric icon="headphones-17" label="Geluisterd" value={listenTime(listened)} hint={`${story.title} · ${clock(position)} van ${clock(total)}`} />
    </View>
  );
}

function Metric({ icon, label, value, hint }: { icon: 'footprints-17' | 'headphones-17'; label: string; value: string; hint: string }) {
  return (
    <View style={{ flex: 1, gap: 5, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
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
    <View style={{ gap: 10, padding: 15, borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T size={15} weight="extra" color={plank.title}>
          Stapjes deze week
        </T>
        <T size={12}>Afgelopen 7 dagen</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 13, alignItems: 'flex-end' }} accessibilityLabel={week.map((w) => `${w.label} ${w.steps} stapjes`).join(', ')}>
        {week.map((w, i) => (
          <View key={i} style={{ flex: 1, height: 93, alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            <T size={10} weight={w.isToday ? 'extra' : 'semi'} leading={1.35}>
              {w.steps}
            </T>
            <View style={{ width: 23, height: w.steps > 0 ? Math.max(4, (w.steps / max) * 50) : 2, borderRadius: 6, backgroundColor: plank.accent }} />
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
    <View style={{ gap: 9, padding: 16, borderRadius: 24, backgroundColor: plank.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 3 }}>
          <T size={16} weight="extra" color={plank.title}>
            Dagdoel stappen
          </T>
          <T size={12} color={plank.accent}>
            Jij bepaalt het tempo
          </T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <RoundButton label="Dagdoel verlagen" size={30} onPress={() => onChange(Math.max(100, goal - 50))}>
            <Glyph name="minus-17" />
          </RoundButton>
          <T size={20} weight="black" color={plank.accent} style={{ minWidth: 48, textAlign: 'center' }}>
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
