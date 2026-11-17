import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirm, notify, ParentGate, ParentHeader } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { stories } from '@/data/stories';
import { AccountError } from '@/state/accounts';
import { Child, isUnlocked, progressFor, useApp } from '@/state/AppState';
import { plank } from '@/theme';

const errorText = (e: unknown) => (e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.');

export default function Kindaccount() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { getChild, parentUnlocked } = useApp();
  const child = id ? getChild(id) : undefined;

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      {!parentUnlocked ? (
        <ParentGate onBack={() => router.back()} />
      ) : (
        <ScrollView contentContainerClassName="gap-4 px-6 pt-3 pb-7" keyboardShouldPersistTaps="handled">
          <ParentHeader title="Kindaccount" subtitle={child ? `${child.name} · profiel, opdrachten en verwijderen` : 'Een kind toevoegen'} />
          {child && <ChildSettings key={child.id} child={child} />}
          <AddChild />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ChildSettings({ child }: { child: Child }) {
  const { updateProfile, updateSettings } = useApp();
  const [name, setName] = useState(child.name);

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed) updateProfile(child.id, { name: trimmed });
    else setName(child.name);
  };

  return (
    <>
      <Card title="Profiel">
        <Field label="Naam" value={name} onChangeText={setName} onBlur={saveName} />
        <AvatarChoice value={child.avatar} onChange={(avatar) => updateProfile(child.id, { avatar })} />
      </Card>

      <Card title="Opdrachten in het verhaal">
        <Toggle
          label="Balansopdrachten"
          hint="Op één been staan, sluipen"
          value={child.settings.balanceTasks}
          onChange={(balanceTasks) => updateSettings(child.id, { balanceTasks })}
        />
        <Toggle
          label="Snelle opdrachten"
          hint="Even vlug lopen"
          value={child.settings.fastTasks}
          onChange={(fastTasks) => updateSettings(child.id, { fastTasks })}
        />
      </Card>

      <Card title="Verhalen">
        {stories.map((s) => {
          const p = progressFor(child, s.id);
          return (
            <View key={s.id} className="flex-row justify-between gap-2.5">
              <T size={14} weight="bold">
                {s.title}
              </T>
              <T size={13} color={plank.accent}>
                {p.done ? 'Uitgeluisterd' : isUnlocked(child, s) ? `Hoofdstuk ${p.chapter + 1} van ${s.chapters.length}` : `Opent bij ${s.unlockAt} stappen`}
              </T>
            </View>
          );
        })}
      </Card>

      <Card title="Stapmeter">
        <T size={14}>
          {child.name} heeft in totaal {child.totalSteps} stapjes gezet. De stappenteller van de telefoon telt alleen terwijl StoryWalk openstaat, niet op de achtergrond.
        </T>
      </Card>

      <RemoveChild child={child} />
    </>
  );
}

// Haalt het kind uit de database, dus daarvoor is internet nodig. Lukt het niet, dan blijft alles staan.
function RemoveChild({ child }: { child: Child }) {
  const { removeChild } = useApp();
  const [busy, setBusy] = useState(false);
  const warning = `${child.name} verdwijnt uit je account, met alle stapjes, luistertijd en stickers. Dit kan niet ongedaan worden gemaakt.`;

  const remove = () =>
    confirm(
      `${child.name} verwijderen?`,
      warning,
      async () => {
        setBusy(true);
        try {
          await removeChild(child.id);
          if (router.canGoBack()) router.back();
          else router.replace('/ouder/overzicht');
        } catch (e) {
          setBusy(false);
          notify('Niet verwijderd', errorText(e));
        }
      },
      'Verwijderen',
    );

  return (
    <Card title="Kind verwijderen">
      <T size={14}>{warning}</T>
      <PillButton label={busy ? 'Bezig met verwijderen…' : `${child.name} verwijderen`} variant="danger" height={46} size={16} onPress={remove} disabled={busy} />
    </Card>
  );
}

function AddChild() {
  const { addChild } = useApp();
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('konijn');
  const [added, setAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    const trimmed = name.trim();
    setBusy(true);
    setError(null);
    try {
      await addChild(trimmed, avatar);
      setAdded(trimmed);
      setName('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Kind toevoegen">
      <Field
        label="Naam"
        value={name}
        onChangeText={(v) => {
          setName(v);
          setAdded(null);
          setError(null);
        }}
        placeholder="Bijvoorbeeld Daan"
      />
      <AvatarChoice value={avatar} onChange={setAvatar} />
      <PillButton label={busy ? 'Bezig met toevoegen…' : 'Toevoegen'} height={50} size={17} disabled={!name.trim() || busy} onPress={add} />
      {added && (
        <T size={13} color={plank.accent}>
          {added} is toegevoegd en staat nu bij 'Wie gaat er lopen?'.
        </T>
      )}
      {error && (
        <T size={13} color="#B3261E" accessibilityRole="alert">
          {error}
        </T>
      )}
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl border border-plank-line bg-plank-cardSoft p-4">
      <T size={16} weight="extra" color={plank.title}>
        {title}
      </T>
      {children}
    </View>
  );
}

function Field(props: { label: string; value: string; onChangeText: (v: string) => void; onBlur?: () => void; placeholder?: string }) {
  return (
    <View className="gap-1.5">
      <T size={13} weight="bold">
        {props.label}
      </T>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        onBlur={props.onBlur}
        placeholder={props.placeholder}
        placeholderTextColor="#9C8B7B"
        autoCapitalize="words"
        className="h-[50px] rounded-2xl border border-plank-line bg-plank-card px-3.5 font-nunito-bold text-[17px] text-plank-text"
      />
    </View>
  );
}

function AvatarChoice({ value, onChange }: { value: AvatarKey; onChange: (v: AvatarKey) => void }) {
  return (
    <View className="flex-row gap-4">
      {(Object.keys(avatars) as AvatarKey[]).map((k) => (
        <Pressable
          key={k}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === k }}
          accessibilityLabel={avatars[k].label}
          onPress={() => onChange(k)}
          className="items-center gap-1"
        >
          <Avatar avatar={k} size={60} border={value === k ? plank.accent : plank.line} />
          <T size={12} weight={value === k ? 'extra' : 'medium'}>
            {avatars[k].label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <View className="flex-1">
        <T size={15} weight="bold">
          {label}
        </T>
        <T size={12}>{hint}</T>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: plank.accent, false: '#CDBFA8' }} thumbColor="#FFFFFF" />
    </View>
  );
}
