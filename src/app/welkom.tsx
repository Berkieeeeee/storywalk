import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { useApp } from '@/state/AppState';
import { plank } from '@/theme';

export default function Welkom() {
  const { hasAccount } = useApp();
  const [noAccount, setNoAccount] = useState(false);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', gap: 26, paddingHorizontal: 24, paddingTop: 18, paddingBottom: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Glyph name="pip" />
          <T size={24} weight="black" color={plank.accent} leading={1.25}>
            Storywalk
          </T>
        </View>

        <Image
          source={images.bos}
          style={{ alignSelf: 'stretch', height: 302, borderRadius: 32 }}
          contentFit="cover"
          accessibilityLabel="Pip de vos en een konijn lopen over een bospad"
        />

        <View style={{ alignSelf: 'stretch', gap: 10 }}>
          <T size={34} weight="extra" color={plank.title} center>
            Kleine stapjes.{'\n'}Grote verhalen.
          </T>
          <T size={16} center>
            Luister, wandel en ontdek samen een nieuw avontuur. Op jullie eigen tempo.
          </T>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 14, marginTop: 'auto' }}>
          <PillButton label="Account maken" onPress={() => router.push('/ouder/account-maken')} />
          <PillButton
            label="Ik heb al een account"
            variant="secondary"
            onPress={() => (hasAccount ? router.replace('/kind') : setNoAccount(true))}
          />
          {noAccount && (
            <T size={13} center>
              Op deze telefoon staat nog geen account. StoryWalk bewaart alles op het toestel zelf, dus maak hier een nieuw account aan.
            </T>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
