import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { Avatar, Button, Card, CircleButton, Txt } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { stories } from '@/data/stories';
import { Child, isUnlocked, progressFor, todayKey, useApp } from '@/state/AppState';
import { colors, fonts } from '@/theme';

const DAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];

function confirm(title: string, message: string, onYes: () => void) {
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

export default function Ouderomgeving() {
  const { state, updateSettings, addChild, removeChild, resetEverything } = useApp();
  const [selectedId, setSelectedId] = useState(state.children[0]?.id);
  const [newName, setNewName] = useState('');
  const [newAvatar, setNewAvatar] = useState<AvatarKey>('konijn');
  const child = state.children.find((c) => c.id === selectedId) ?? state.children[0];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Txt variant="h2">Ouderomgeving</Txt>
            <Txt variant="small">Hoi {state.parentName}</Txt>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.dismissTo('/kind')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}
          >
            <Icon name="lock" size={18} />
            <Txt variant="label" style={{ fontSize: 14 }}>
              Sluiten
            </Txt>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {state.children.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityState={{ selected: c.id === child?.id }}
              onPress={() => setSelectedId(c.id)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 8,
                paddingLeft: 8,
                paddingRight: 16,
                borderRadius: 30,
                backgroundColor: c.id === child?.id ? colors.claySoft : colors.card,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Avatar avatar={c.avatar} size={40} />
              <Txt variant="label">{c.name}</Txt>
            </Pressable>
          ))}
        </ScrollView>

        {child ? <ChildPanel child={child} onSettings={(patch) => updateSettings(child.id, patch)} /> : null}

        <Card style={{ gap: 12 }}>
          <Txt variant="label">Kind toevoegen</Txt>
          <TextInput
            accessibilityLabel="Naam van het kind"
            value={newName}
            onChangeText={setNewName}
            placeholder="Naam"
            placeholderTextColor="#9C8B7B"
            style={{ height: 50, borderRadius: 16, borderWidth: 2, borderColor: colors.line, paddingHorizontal: 14, fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink }}
          />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {(Object.keys(avatars) as AvatarKey[]).map((k) => (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: newAvatar === k }} accessibilityLabel={avatars[k].label} onPress={() => setNewAvatar(k)}>
                <Avatar avatar={k} size={56} border={newAvatar === k ? colors.orange : colors.line} />
              </Pressable>
            ))}
          </View>
          <Button
            label="Toevoegen"
            variant="secondary"
            disabled={!newName.trim()}
            onPress={() => {
              addChild(newName.trim(), newAvatar);
              setNewName('');
            }}
          />
        </Card>

        <Card style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="shield" size={22} />
            <Txt variant="label">Privacy</Txt>
          </View>
          <Txt variant="small">
            StoryWalk bewaart alleen de naam, het figuurtje, het aantal stapjes per dag en hoe ver elk verhaal is. Alles blijft op dit toestel en wordt nergens naartoe gestuurd. De pincode staat in de beveiligde opslag van de telefoon.
          </Txt>
          {child && (
            <Pressable accessibilityRole="button" onPress={() => confirm(`${child.name} verwijderen?`, 'Alle stapjes en stickers van dit kind worden gewist.', () => removeChild(child.id))}>
              <Txt variant="label" color="#B3261E" style={{ paddingVertical: 8 }}>
                Gegevens van {child.name} verwijderen
              </Txt>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              confirm('Alles wissen?', 'Het account, de pincode en alle kinderen worden van dit toestel verwijderd.', async () => {
                await resetEverything();
                router.dismissTo('/welkom');
              })
            }
          >
            <Txt variant="label" color="#B3261E" style={{ paddingVertical: 8 }}>
              Account en alle gegevens wissen
            </Txt>
          </Pressable>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function ChildPanel({ child, onSettings }: { child: Child; onSettings: (patch: Partial<Child['settings']>) => void }) {
  const today = child.days[todayKey()] ?? 0;
  const week = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return { label: DAYS[d.getDay()], steps: child.days[todayKey(d)] ?? 0, isToday: i === 6 };
  });
  const max = Math.max(child.settings.dailyGoal, ...week.map((w) => w.steps));
  const goal = child.settings.dailyGoal;

  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, gap: 2 }}>
          <Txt variant="small">Stapjes vandaag</Txt>
          <Txt variant="h2">
            {today} <Txt variant="small">/ {goal}</Txt>
          </Txt>
        </Card>
        <Card style={{ flex: 1, gap: 2 }}>
          <Txt variant="small">Stickers</Txt>
          <Txt variant="h2">
            {child.stickers.length} <Txt variant="small">/ {stories.length}</Txt>
          </Txt>
        </Card>
      </View>

      <Card style={{ gap: 10 }}>
        <Txt variant="label">Stapjes deze week</Txt>
        <View style={{ height: 110, flexDirection: 'row', alignItems: 'flex-end', gap: 10 }} accessibilityLabel={week.map((w) => `${w.label} ${w.steps}`).join(', ')}>
          {week.map((w, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  width: '100%',
                  height: Math.max(4, (w.steps / max) * 90),
                  borderRadius: 8,
                  backgroundColor: w.isToday ? colors.clay : w.steps >= goal ? colors.green : '#CFE0C8',
                }}
              />
              <Txt variant="small" style={{ fontSize: 12 }}>
                {w.label}
              </Txt>
            </View>
          ))}
        </View>
      </Card>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Txt variant="label">Dagdoel</Txt>
          <Txt variant="small">Kies wat haalbaar is</Txt>
        </View>
        <CircleButton icon="minus" label="Dagdoel verlagen" size={44} onPress={() => onSettings({ dailyGoal: Math.max(100, goal - 50) })} />
        <Txt variant="h3" style={{ minWidth: 56, textAlign: 'center' }}>
          {goal}
        </Txt>
        <CircleButton icon="plus" label="Dagdoel verhogen" size={44} onPress={() => onSettings({ dailyGoal: Math.min(5000, goal + 50) })} />
      </Card>

      <Card style={{ gap: 4 }}>
        <Txt variant="label">Opdrachten in het verhaal</Txt>
        <SettingRow label="Balansopdrachten" hint="Op één been staan, sluipen" value={child.settings.balanceTasks} onChange={(v) => onSettings({ balanceTasks: v })} />
        <SettingRow label="Snelle opdrachten" hint="Even vlug lopen" value={child.settings.fastTasks} onChange={(v) => onSettings({ fastTasks: v })} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Txt variant="label">Verhalen</Txt>
        {stories.map((s) => {
          const p = progressFor(child, s.id);
          const open = isUnlocked(child, s);
          return (
            <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt variant="small" style={{ color: colors.ink, fontFamily: fonts.bodyBold }}>
                {s.title}
              </Txt>
              <Txt variant="small">
                {p.done ? 'Uit' : open ? `Hoofdstuk ${p.chapter + 1} van ${s.chapters.length}` : `Opent bij ${s.unlockAt} stapjes`}
              </Txt>
            </View>
          );
        })}
      </Card>
    </>
  );
}

function SettingRow({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt style={{ fontFamily: fonts.bodyBold, fontSize: 15 }}>{label}</Txt>
        <Txt variant="small">{hint}</Txt>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: colors.green, false: '#CDBFA8' }} thumbColor={colors.white} />
    </View>
  );
}
