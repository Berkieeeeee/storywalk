import { createContext, useContext } from 'react';

// Bij het wisselen van tab geeft Expo Router de [id] uit de map erboven niet altijd mee aan het
// tabscherm. De tabindeling kent het kind wel en geeft het via deze context door.
export const ChildIdContext = createContext<string>('');

export function useChildId() {
  return useContext(ChildIdContext);
}
