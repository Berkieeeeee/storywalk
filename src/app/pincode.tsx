import { Redirect } from 'expo-router';
import React from 'react';
import { ChoosePin } from '@/components/PinPad';
import { SetupHeader } from '@/components/SetupHeader';
import { Screen } from '@/components/ui';
import { useApp } from '@/state/AppState';

// De pincode voor de ouderomgeving hoort bij het toestel: na het registreren en na het inloggen
// op een nieuwe telefoon kiest de ouder er een.
export default function Pincode() {
  const { hasPin, changePin } = useApp();

  // De pincode is bewaard: door naar de app.
  if (hasPin) return <Redirect href="/" />;

  return (
    <Screen>
      <SetupHeader step={3} />
      <ChoosePin onDone={changePin} />
    </Screen>
  );
}
