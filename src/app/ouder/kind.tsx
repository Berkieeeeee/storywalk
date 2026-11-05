import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirm, ParentGate, ParentHeader } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { avatars, AvatarKey } from '@/data/images';
import { stories } from '@/data/stories';
import { Child, isUnlocked, progressFor, useApp } from '@/state/AppState';
import { fonts, plank } from '@/theme';

export default function Kindaccount() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { getChild, parentUnlocked } = useApp();
  const child = id ? getChild(id) : undefined;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
      {!parentUnlocked ? (
        <ParentGate onBack={() => router.back()} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 28, gap: 16 }} keyboardShouldPersistTaps="handled">
          <ParentHeader title="Kindaccount" subtitle={child ? `${child.name} · profiel en stapmeter` : 'Een kind toevoegen'} />
          {child && <ChildSettings key={child.id} child={child} />}
          <AddChild />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ChildSettings({ child }: { child: Child }) {
  const { updateProfile, updateSettings, removeChild } = useApp();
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
            <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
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

      <Pressable
        accessibilityRole="button"
        onPress={() =>
          confirm(`${child.name} verwijderen?`, 'Alle stapjes, luistertijd en stickers van dit kind worden gewist.', () => {
            removeChild(child.id);
            router.back();
          })
        }
        style={{ paddingVertical: 6 }}
      >
        <T size={15} weight="extra" color="#B3261E">
          Gegevens van {child.name} verwijderen
        </T>
      </Pressable>
    </>
  );
}

function AddChild() {
  const { addChild } = useApp();
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('konijn');
  const [added, setAdded] = useState<string | null>(null);

  return (
    <Card title="Kind toevoegen">
      <Field
        label="Naam"
        value={name}
        onChangeText={(v) => {
          setName(v);
          setAdded(null);
        }}
        placeholder="Bijvoorbeeld Daan"
      />
      <AvatarChoice value={avatar} onChange={setAvatar} />
      <PillButton
        label="Toevoegen"
        height={50}
        size={17}
        disabled={!name.trim()}
        onPress={() => {
          addChild(name.trim(), avatar);
          setAdded(name.trim());
          setName('');
        }}
      />
      {added && (
        <T size={13} color={plank.accent}>
          {added} is toegevoegd en staat nu bij 'Wie gaat er lopen?'.
        </T>
      )}
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: plank.line, backgroundColor: plank.cardSoft }}>
      <T size={16} weight="extra" color={plank.title}>
        {title}
      </T>
      {children}
    </View>
  );
}

function Field(props: { label: string; value: string; onChangeText: (v: string) => void; onBlur?: () => void; placeholder?: string }) {
  return (
    <View style={{ gap: 6 }}>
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
        style={{
          height: 50,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: plank.line,
          backgroundColor: plank.card,
          paddingHorizontal: 14,
          fontFamily: fonts.bodyBold,
          fontSize: 17,
          color: plank.text,
        }}
      />
    </View>
  );
}

function AvatarChoice({ value, onChange }: { value: AvatarKey; onChange: (v: AvatarKey) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16 }}>
      {(Object.keys(avatars) as AvatarKey[]).map((k) => (
        <Pressable
          key={k}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === k }}
          accessibilityLabel={avatars[k].label}
          onPress={() => onChange(k)}
          style={{ alignItems: 'center', gap: 4 }}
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
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <T size={15} weight="bold">
          {label}
        </T>
        <T size={12}>{hint}</T>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: plank.accent, false: '#CDBFA8' }} thumbColor="#FFFFFF" />
    </View>
  );
}
