import type { BottomTabBarProps } from 'expo-router/js-tabs';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '@/state/AppState';
import { plank } from '@/theme';
import { Glyph, GlyphName } from './Glyph';
import { T } from './plank';

const TABS: Record<string, { label: string; icon: GlyphName }> = {
  index: { label: 'Vandaag', icon: 'house-22' },
  verhalen: { label: 'Verhalen', icon: 'book-open-22' },
  ouders: { label: 'Ouders', icon: 'lock-22' },
};

export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { setParentUnlocked } = useApp();
  const current = state.routes[state.index]?.name;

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
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = i === state.index;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (focused || event.defaultPrevented) return;
          // Wie de ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen.
          if (current === 'ouders') setParentUnlocked(false);
          navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tab.label}
            onPress={onPress}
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
