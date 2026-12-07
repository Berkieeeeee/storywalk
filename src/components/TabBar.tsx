import type { BottomTabBarProps } from 'expo-router/js-tabs';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { images, ImageKey } from '@/data/images';
import { plank } from '@/theme';
import { Glyph, GlyphName } from './Glyph';
import { Image } from './NativeWindImage';
import { T } from './plank';

function useTabPress({ state, emitter, navigateToTab }: BottomTabBarProps) {
  return (routeKey: string, focused: boolean) => {
    const event = emitter.emit({ type: 'tabPress', target: routeKey, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(routeKey);
  };
}

const PARENT_TABS: Record<string, { label: string; icon: GlyphName }> = {
  index: { label: 'Vandaag', icon: 'house-22' },
  verhalen: { label: 'Verhalen', icon: 'book-open-22' },
  locatie: { label: 'Locatie', icon: 'map-pin-22' },
  overzicht: { label: 'Ouders', icon: 'lock-22' },
};

/** Tabbalk van de ouderomgeving, zoals in het ontwerp. */
export function TabBar(props: BottomTabBarProps) {
  const { state, insets } = props;
  const press = useTabPress(props);

  return (
    <View
      role="tablist"
      className="flex-row gap-2 border-t border-plank-line bg-plank-cardSoft px-6 pt-2.5"
      style={{ paddingBottom: Math.max(insets.bottom, 12) }}
    >
      {state.routes.map((route, i) => {
        const tab = PARENT_TABS[route.name];
        if (!tab) return null;
        const focused = i === state.index;
        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tab.label}
            onPress={() => press(route.key, focused)}
            className="flex-1 items-center gap-[3px]"
          >
            <View className={`h-[30px] w-[58px] items-center justify-center rounded-full ${focused ? 'bg-plank-peach' : 'bg-plank-cardSoft'}`}>
              <Glyph name={tab.icon} />
            </View>
            <T size={12} weight={focused ? 'extra' : 'semi'} color={focused ? plank.accent : plank.text} leading={1.35}>
              {tab.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const KID_TABS: Record<string, { label: string; image: ImageKey }> = {
  index: { label: 'Avontuur', image: 'bospad' },
  stickers: { label: 'Stickers', image: 'stickerMaanbos' },
  schatten: { label: 'Schatten', image: 'pip' },
  beloningen: { label: 'Beloningen', image: 'konijn' },
};

/** Tabbalk van het kindportaal: grote plaatjes, zodat kinderen die nog niet lezen ook weten waar ze heen gaan. */
export function KidTabBar(props: BottomTabBarProps) {
  const { state, insets } = props;
  const press = useTabPress(props);

  return (
    <View
      role="tablist"
      className="flex-row border-t border-line bg-card px-6 pt-2.5"
      style={{ paddingBottom: Math.max(insets.bottom, 12) + 12 }}
    >
      {state.routes.map((route, i) => {
        const tab = KID_TABS[route.name];
        if (!tab) return null;
        const focused = i === state.index;
        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tab.label}
            onPress={() => press(route.key, focused)}
            className="flex-1 items-center gap-1"
          >
            <Image
              source={images[tab.image]}
              className={`h-[54px] w-[54px] rounded-full border-4 ${focused ? 'border-orange' : 'border-card opacity-60'}`}
              contentFit="cover"
            />
            <Text className={`font-nunito-extra text-[12px] ${focused ? 'text-clay' : 'text-muted'}`}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
