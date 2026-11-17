import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useApp } from '@/state/AppState';

// Het begin van de app, en waar inloggen, uitloggen en elk afgeschermd scherm op uitkomen (zie
// src/app/_layout.tsx). Stuurt de ouder naar het eerste wat nog ontbreekt: een account, een kind,
// een pincode op dit toestel. Daarna de app in.
export default function Index() {
  const { loggedIn, hasPin, state } = useApp();
  const target = !loggedIn ? '/welkom' : state.children.length === 0 ? '/eerste-kind' : !hasPin ? '/pincode' : '/kind';

  // De navigatie begint hier opnieuw: wat eronder lag, bijvoorbeeld de schermen van voor het
  // inloggen of uitloggen, verdwijnt. Zo gaat 'terug' nooit naar een scherm van daarvoor.
  useFocusEffect(
    useCallback(() => {
      if (router.canDismiss()) router.dismissAll();
      router.replace(target);
    }, [target]),
  );
  return null;
}
