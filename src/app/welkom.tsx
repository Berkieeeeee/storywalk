import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Avatar, Button, Screen, Txt } from '@/components/ui';
import { images } from '@/data/images';

export default function Welkom() {
  return (
    <Screen style={{ gap: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 8 }}>
        <Avatar avatar="pip" size={36} />
        <Txt variant="h3">StoryWalk</Txt>
      </View>
      <Image source={images.bos} style={{ width: '100%', height: 300, borderRadius: 32 }} contentFit="cover" accessibilityLabel="Pip de vos en een konijn lopen over een bospad" />
      <View style={{ gap: 10 }}>
        <Txt variant="title" center>
          Kleine stapjes.{'\n'}Grote verhalen.
        </Txt>
        <Txt center color="#6E5A4A">
          Elk stapje brengt het luisterverhaal verder. Lopen, luisteren en ontdekken, in het tempo van je kind.
        </Txt>
      </View>
      <View style={{ marginTop: 'auto', gap: 10 }}>
        <Button label="Account maken als ouder" onPress={() => router.push('/ouder/account-maken')} />
        <Txt variant="small" center>
          Een ouder maakt het account aan. Je kind heeft geen e-mailadres nodig.
        </Txt>
      </View>
    </Screen>
  );
}
