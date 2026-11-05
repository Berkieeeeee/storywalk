import { Image } from 'expo-image';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { images, ImageKey } from '@/data/images';
import { colors, fonts, plank } from '@/theme';
import { Glyph, GlyphName } from './Glyph';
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
  overzicht: { label: 'Ouders', icon: 'lock-22' },
};

/** Tabbalk van de ouderomgeving, zoals in het ontwerp. */
export function TabBar(props: BottomTabBarProps) {
  const { state, insets } = props;
  const press = useTabPress(props);

  return (
    <View
      role="tablist"
      style={{
        flexDirection: 'row',
        gap: 8,
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom, 12),
        paddingHorizontal: 24,
        backgroundColor: plank.cardSoft,
        borderTopWidth: 1,
        borderTopColor: plank.line,
      }}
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
            style={{ flex: 1, alignItems: 'center', gap: 3 }}
          >
            <View
              style={{
                width: 58,
                height: 30,
                borderRadius: 100,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: focused ? plank.peach : plank.cardSoft,
              }}
            >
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
  stickers: { label: 'Stickers', image: 'pip' },
};

/** Tabbalk van het kindportaal: grote plaatjes, zodat kinderen die nog niet lezen ook weten waar ze heen gaan. */
export function KidTabBar(props: BottomTabBarProps) {
  const { state, insets } = props;
  const press = useTabPress(props);

  return (
    <View
      role="tablist"
      style={{
        flexDirection: 'row',
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom, 12),
        paddingHorizontal: 24,
        backgroundColor: colors.card,
        borderTopWidth: 1,
        borderTopColor: colors.line,
      }}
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
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <Image
              source={images[tab.image]}
              style={{
                width: 54,
                height: 54,
                borderRadius: 27,
                borderWidth: 4,
                borderColor: focused ? colors.orange : colors.card,
                opacity: focused ? 1 : 0.6,
              }}
              contentFit="cover"
            />
            <Text style={{ fontFamily: fonts.bodyExtra, fontSize: 15, color: focused ? colors.clay : colors.muted }}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
