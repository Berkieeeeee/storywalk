import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Child, newlyUnlocked } from '@/state/AppState';

/** Toont 'Hoera, een nieuw verhaal!' zodra het kind genoeg stapjes heeft gezet voor een nieuw verhaal. */
export function useNewStory(child: Child | undefined) {
  const childId = child?.id;
  const storyId = child ? newlyUnlocked(child)?.id : undefined;
  useFocusEffect(
    useCallback(() => {
      if (childId && storyId) router.push({ pathname: '/kind/[id]/nieuw-verhaal', params: { id: childId, story: storyId } });
    }, [childId, storyId]),
  );
}
