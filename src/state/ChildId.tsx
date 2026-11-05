import { createContext, useContext } from 'react';
import { Child, useApp } from './AppState';

// Bij het wisselen van tab geeft Expo Router de [id] uit de map erboven niet altijd mee aan het
// tabscherm. Het kindportaal kent het kind wel en geeft het via deze context door.
export const ChildIdContext = createContext<string>('');

export function useChildId() {
  return useContext(ChildIdContext);
}

// In de ouderomgeving kiest de ouder bovenin welk kind hij bekijkt. Alle tabs volgen die keuze.
export const ParentChildContext = createContext<{ childId: string | undefined; setChildId: (id: string) => void }>({
  childId: undefined,
  setChildId: () => {},
});

export function useParentChild(): { child: Child | undefined; setChildId: (id: string) => void } {
  const { childId, setChildId } = useContext(ParentChildContext);
  const { state } = useApp();
  const child = state.children.find((c) => c.id === childId) ?? state.children[0];
  return { child, setChildId };
}
