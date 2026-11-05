import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirm, ParentGate, ParentHeader } from '@/components/ouder';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { PillButton, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { listenTime } from '@/data/stories';
import { Child, todayKey, useApp } from '@/state/AppState';
import { plank } from '@/theme';

export default function Toezicht() {
  const { state, parentUnlocked, resetEverything } = useApp();

  if (!parentUnlocked) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
        <ParentGate onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 28, gap: 16 }}>
        <ParentHeader title="Ouderlijk toezicht" subtitle="Oudercode, luistertijd en privacy" />

        <ChangePin />

        <Card title="Luistertijd">
          {state.children.length === 0 && <T size={14}>Er is nog geen kind toegevoegd.</T>}
          {state.children.map((c) => (
            <ListenRow key={c.id} child={c} />
          ))}
        </Card>

        <Card title="Privacy">
          <T size={14}>
            StoryWalk bewaart alleen de naam, het figuurtje, het aantal stapjes per dag, de luistertijd en hoe ver elk verhaal is. Alles blijft op dit toestel en
            wordt nergens naartoe gestuurd. De oudercode staat in de beveiligde opslag van de telefoon.
          </T>
        </Card>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            confirm('Alles wissen?', 'Het account, de oudercode en alle kinderen worden van dit toestel verwijderd.', () => {
              router.dismissAll();
              router.replace('/welkom');
              resetEverything();
            })
          }
          style={{ paddingVertical: 6 }}
        >
          <T size={15} weight="extra" color="#B3261E">
            Account en alle gegevens wissen
          </T>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

type PinStep = 'idle' | 'new' | 'repeat' | 'saved';

function ChangePin() {
  const { changePin } = useApp();
  const [step, setStep] = useState<PinStep>('idle');
  const [first, setFirst] = useState('');
  const [value, setValue] = useState('');
  const [mismatch, setMismatch] = useState(false);

  const onChange = async (v: string) => {
    setValue(v);
    setMismatch(false);
    if (v.length < PIN_LENGTH) return;
    if (step === 'new') {
      setFirst(v);
      setTimeout(() => {
        setValue('');
        setStep('repeat');
      }, 150);
      return;
    }
    if (v === first) {
      await changePin(v);
      setValue('');
      setStep('saved');
    } else {
      setMismatch(true);
      setTimeout(() => {
        setValue('');
        setFirst('');
        setStep('new');
      }, 700);
    }
  };

  return (
    <Card title="Oudercode">
      {step === 'idle' || step === 'saved' ? (
        <>
          <T size={14}>{step === 'saved' ? 'De nieuwe oudercode is bewaard.' : 'Met deze vier cijfers open je de ouderomgeving. Kies iets wat je kind niet weet.'}</T>
          <PillButton label="Oudercode wijzigen" variant="secondary" height={46} size={16} onPress={() => setStep('new')} style={{ borderWidth: 1, borderColor: plank.line }} />
        </>
      ) : (
        <>
          <T size={14} color={mismatch ? '#B3261E' : plank.text}>
            {mismatch ? 'De codes zijn niet hetzelfde. Probeer het opnieuw.' : step === 'new' ? 'Kies een nieuwe oudercode' : 'Herhaal de nieuwe oudercode'}
          </T>
          <PinDots length={value.length} error={mismatch} />
          <PinPad value={value} onChange={onChange} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setValue('');
              setFirst('');
              setStep('idle');
            }}
            style={{ alignSelf: 'center', paddingVertical: 6 }}
          >
            <T size={15} weight="extra" color={plank.accent}>
              Annuleren
            </T>
          </Pressable>
        </>
      )}
    </Card>
  );
}

function ListenRow({ child }: { child: Child }) {
  const week = Array.from({ length: 7 }).reduce<number>((sum, _, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return sum + (child.listened[todayKey(d)] ?? 0);
  }, 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Avatar avatar={child.avatar} size={36} />
      <T size={15} weight="bold" style={{ flex: 1 }}>
        {child.name}
      </T>
      <View style={{ alignItems: 'flex-end' }}>
        <T size={13} weight="extra" color={plank.accent}>
          Vandaag {listenTime(child.listened[todayKey()] ?? 0)}
        </T>
        <T size={12}>Deze week {listenTime(week)}</T>
      </View>
    </View>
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
