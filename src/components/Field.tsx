import React from 'react';
import { TextInput, TextInputProps, View } from 'react-native';
import { Txt } from './ui';

type FieldProps = Omit<TextInputProps, 'style' | 'className'> & {
  label: string;
  error?: boolean;
};

/** Invulveld met een label erboven, voor de ouderschermen. */
export function Field({ label, error, ...rest }: FieldProps) {
  return (
    <View className="gap-2">
      <Txt variant="label">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#9C8B7B"
        {...rest}
        className={`h-14 rounded-[18px] border-2 bg-card px-4 font-nunito-bold text-lg text-ink ${error ? 'border-danger' : 'border-line'}`}
      />
    </View>
  );
}

export const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
