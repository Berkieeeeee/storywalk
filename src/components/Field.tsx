import React, { useState } from 'react';
import { Pressable, TextInput, TextInputInstance, TextInputProps, View } from 'react-native';
import { colors } from '@/theme';
import { Txt } from './ui';

type FieldProps = Omit<TextInputProps, 'style' | 'className'> & {
  label: string;
  error?: boolean;
  /** Om vanuit het vorige veld naar dit veld te springen. */
  inputRef?: React.Ref<TextInputInstance>;
};

/** Invulveld met een label erboven, voor de ouderschermen. Bij een wachtwoord staat er een knop om het te tonen. */
export function Field({ label, error, inputRef, secureTextEntry, ...rest }: FieldProps) {
  const [hidden, setHidden] = useState(true);
  return (
    <View className="gap-2">
      <Txt variant="label">{label}</Txt>
      <View>
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          placeholderTextColor="#9C8B7B"
          {...rest}
          secureTextEntry={secureTextEntry && hidden}
          className={`h-14 rounded-[18px] border-2 bg-card font-nunito-bold text-lg text-ink ${secureTextEntry ? 'pl-4 pr-24' : 'px-4'} ${error ? 'border-danger' : 'border-line'}`}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Wachtwoord tonen' : 'Wachtwoord verbergen'}
            onPress={() => setHidden((v) => !v)}
            className="absolute right-0 top-0 h-14 justify-center px-4"
          >
            <Txt variant="label" color={colors.clay}>
              {hidden ? 'Toon' : 'Verberg'}
            </Txt>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
