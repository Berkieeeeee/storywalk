import { router } from 'expo-router';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { PillButton, T } from '@/components/plank';
import { images } from '@/data/images';
import { plank } from '@/theme';

export default function Welkom() {

  return (
    <SafeAreaView className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="flex-grow items-center gap-[26px] px-6 pt-[18px] pb-5">
        <View className="flex-row items-center gap-2.5">
          <Glyph name="pip" />
          <T size={24} weight="black" color={plank.accent} leading={1.25}>
            Storywalk
          </T>
        </View>

        <Image
          source={images.bos}
          className="h-[302px] self-stretch rounded-[32px]"
          contentFit="cover"
          accessibilityLabel="Pip de vos en een konijn lopen over een bospad"
        />

        <View className="self-stretch gap-2.5">
          <T size={34} weight="extra" color={plank.title} center>
            Kleine stapjes.{'\n'}Grote verhalen.
          </T>
          <T size={16} center>
            Luister, wandel en ontdek samen een nieuw avontuur. Op jullie eigen tempo.
          </T>
        </View>

        <View className="mt-auto self-stretch gap-3.5">
          <PillButton label="Account maken" onPress={() => router.push('/registreren')} />
          <PillButton label="Inloggen" variant="secondary" onPress={() => router.push('/inloggen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
