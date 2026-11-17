import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirm, notify, ParentGate, ParentHeader } from '@/components/ouder';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { PillButton, T } from '@/components/plank';
import { Avatar } from '@/components/ui';
import { listenTime } from '@/data/stories';
import { AccountError } from '@/state/accounts';
import { Child, todayKey, useApp } from '@/state/AppState';
import { plank } from '@/theme';

export default function Toezicht() {
  const { state, parentUnlocked, email, logout, deleteAccount } = useApp();

  // Eerst terug naar het begin, anders tonen de schermen eronder even een leeg account.
  const leave = (then: () => Promise<void>) => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/welkom');
    then();
  };

  // Eerst uit de database; lukt dat niet (bijvoorbeeld geen internet), dan blijft alles zoals het was.
  const onDelete = () =>
    confirm('Account verwijderen?', 'Je account en alle kinderen, stapjes, luistertijd en stickers worden definitief verwijderd.', () => {
      deleteAccount()
        .then(() => leave(logout))
        .catch((e) => notify('Niet verwijderd', e instanceof AccountError ? e.message : 'Er ging iets mis. Probeer het opnieuw.'));
    });

  if (!parentUnlocked) {
    return (
      <SafeAreaView className="flex-1 bg-plank-paper">
        <ParentGate onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-4 px-6 pt-3 pb-7">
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
            StoryWalk bewaart alleen de naam, het figuurtje, het aantal stapjes per dag, de luistertijd en hoe ver elk verhaal is. Die gegevens staan bij je account in
            de beveiligde database van StoryWalk, zodat je op een andere telefoon kunt inloggen. Alleen jij kunt ze zien. Je wachtwoord wordt niet zelf bewaard, alleen
            een controlewaarde waaruit het niet terug te halen is. De oudercode verlaat de telefoon niet en staat in de beveiligde opslag ervan.
          </T>
        </Card>

        <Card title="Account">
          <T size={14}>Ingelogd als {email}</T>
          <PillButton label="Uitloggen" variant="secondary" height={46} size={16} onPress={() => leave(logout)} className="border border-plank-line" />
        </Card>

        <Pressable accessibilityRole="button" onPress={onDelete} className="py-1.5">
          <T size={15} weight="extra" color="#B3261E">
            Account en alle gegevens verwijderen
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
          <PillButton label="Oudercode wijzigen" variant="secondary" height={46} size={16} onPress={() => setStep('new')} className="border border-plank-line" />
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
            className="self-center py-1.5"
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
    <View className="flex-row items-center gap-3">
      <Avatar avatar={child.avatar} size={36} />
      <T size={15} weight="bold" className="flex-1">
        {child.name}
      </T>
      <View className="items-end">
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
    <View className="gap-3 rounded-3xl border border-plank-line bg-plank-cardSoft p-4">
      <T size={16} weight="extra" color={plank.title}>
        {title}
      </T>
      {children}
    </View>
  );
}
