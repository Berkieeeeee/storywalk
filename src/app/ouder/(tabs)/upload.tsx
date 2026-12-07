import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Field } from '@/components/Field';
import { Glyph } from '@/components/Glyph';
import { Icon } from '@/components/Icon';
import { PillButton, RoundButton, T } from '@/components/plank';
import type { AudiobookCatalogDTO } from '@/state/dto';
import { cacheAudiobook } from '@/db/audiobookStore';
import { createLocalAudiobook } from '@/state/audiobooks';
import { uploadAudiobook } from '@/state/database';
import { useSQLiteContext } from 'expo-sqlite';
import { useApp } from '@/state/AppState';
import { plank } from '@/theme';

type PickedFile = DocumentPicker.DocumentPickerAsset;
type NativeFilePart = { uri: string; name: string; type: string };
const UPLOAD_CODE = '3456';

function appendFile(form: FormData, field: string, file: PickedFile) {
  if (file.file) {
    form.append(field, file.file);
    return;
  }
  const nativeForm = form as FormData & { append(name: string, value: NativeFilePart): void };
  nativeForm.append(field, {
    uri: file.uri,
    name: file.name,
    type: file.mimeType ?? 'application/octet-stream',
  });
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileChoice({ label, file, onPress }: { label: string; file: PickedFile | null; onPress: () => void }) {
  return (
    <View className="gap-2">
      <T size={14} weight="extra" color={plank.title}>
        {label}
      </T>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        className="min-h-[58px] flex-row items-center gap-3 rounded-[18px] border-2 border-plank-line bg-plank-card px-4 py-3 active:opacity-80"
      >
        <Glyph name={file ? 'book-open-22' : 'plus-17'} />
        <View className="flex-1 gap-0.5">
          <T size={15} weight="extra" color={plank.accent}>
            {file?.name ?? 'Kies een bestand'}
          </T>
          {file?.size !== undefined && <T size={12} color={plank.textSoft}>{formatBytes(file.size)}</T>}
        </View>
      </Pressable>
    </View>
  );
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

export default function UploadAudiobook() {
  const db = useSQLiteContext();
  const { addLocalAudiobook, allowSystemDialog, refreshAudiobooks } = useApp();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [audio, setAudio] = useState<PickedFile | null>(null);
  const [cover, setCover] = useState<PickedFile | null>(null);
  const [localOnly, setLocalOnly] = useState(true);
  const [uploadCode, setUploadCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<AudiobookCatalogDTO | null>(null);

  const chooseFile = async (kind: 'audio' | 'cover') => {
    setError(null);
    try {
      const result = await allowSystemDialog(() =>
        DocumentPicker.getDocumentAsync({
          type:
            kind === 'audio'
              ? ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a']
              : ['image/jpeg', 'image/png', 'image/webp'],
          copyToCacheDirectory: true,
          base64: false,
        }),
      );
      if (result.canceled) return;
      const selected = result.assets[0];
      if (kind === 'audio') setAudio(selected);
      else setCover(selected);
      setUploaded(null);
    } catch (e) {
      console.warn('Bestand kiezen mislukt:', e);
      setError('Het bestand kon niet worden geopend. Probeer het opnieuw.');
    }
  };

  const submit = async () => {
    if (busy) return;
    if (!title.trim() || !description.trim() || !audio || !cover) {
      setError('Vul de titel en beschrijving in en kies een audiobestand en omslag.');
      return;
    }
    if (!localOnly && uploadCode !== UPLOAD_CODE) {
      setError('Vul de juiste uploadcode in om naar de server te uploaden.');
      return;
    }

    setBusy(true);
    setError(null);
    setUploaded(null);
    try {
      let book: AudiobookCatalogDTO;
      if (localOnly) {
        book = await createLocalAudiobook(db, title.trim(), description.trim(), audio, cover);
        addLocalAudiobook(book);
      } else {
        const form = new FormData();
        form.append('title', title.trim());
        form.append('description', description.trim());
        appendFile(form, 'audio', audio);
        appendFile(form, 'cover', cover);
        book = await uploadAudiobook(form);
        await cacheAudiobook(db, book);
        await refreshAudiobooks();
      }
      setUploaded(book);
      setUploadCode('');
    } catch (e) {
      console.warn('Audioboek opslaan mislukt:', e);
      setError(e instanceof Error ? e.message : 'Het audioboek kon niet worden opgeslagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <ScrollView contentContainerClassName="gap-5 px-6 pt-3.5 pb-7">
        <View className="flex-row items-center gap-3">
          <RoundButton label="Terug naar verhalen" onPress={() => router.back()}>
            <Glyph name="chevron-down-24" />
          </RoundButton>
          <View className="flex-1">
            <T size={26} weight="extra" color={plank.title}>Audioboek uploaden</T>
          </View>
        </View>

        <T size={14} color={plank.textSoft}>
          Kies een audiobestand en omslag. Je kunt het boek uploaden naar de server of alleen op dit toestel bewaren.
        </T>

        <Field label="Titel" value={title} onChangeText={(value) => { setTitle(value); setUploaded(null); }} placeholder="Bijvoorbeeld: Pip en het grote bos" maxLength={120} />

        <View className="gap-2">
          <T size={14} weight="extra" color={plank.title}>Beschrijving</T>
          <TextInput
            accessibilityLabel="Beschrijving"
            value={description}
            onChangeText={(value) => { setDescription(value); setUploaded(null); }}
            placeholder="Een korte beschrijving van het luisterboek"
            placeholderTextColor="#9C8B7B"
            multiline
            textAlignVertical="top"
            maxLength={2000}
            className="min-h-[116px] rounded-[18px] border-2 border-plank-line bg-plank-card px-4 py-3 font-nunito-bold text-base text-plank-text"
          />
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: localOnly }}
          accessibilityLabel="Alleen op dit toestel bewaren"
          onPress={() => {
            setLocalOnly((value) => !value);
            setUploadCode('');
            setUploaded(null);
          }}
          className="flex-row items-center gap-3 rounded-[18px] border border-plank-line bg-plank-card p-4 active:opacity-80"
        >
          <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${localOnly ? 'border-plank-accent bg-plank-accent' : 'border-plank-line bg-plank-paper'}`}>
            {localOnly && <Icon name="check" size={16} color="#FFFFFF" />}
          </View>
          <View className="flex-1 gap-0.5">
            <T size={14} weight="extra" color={plank.title}>Alleen lokaal bewaren</T>
            <T size={12} color={plank.textSoft}>Niet uploaden; alleen beschikbaar op dit toestel.</T>
          </View>
        </Pressable>

        {!localOnly && (
          <Field
            label="Uploadcode"
            value={uploadCode}
            onChangeText={(value) => {
              setUploadCode(value.replace(/\D/g, '').slice(0, 4));
              setError(null);
              setUploaded(null);
            }}
            placeholder="Vul de code in"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
          />
        )}

        <FileChoice label="Compleet audiobestand" file={audio} onPress={() => chooseFile('audio')} />
        <FileChoice label="Omslagafbeelding" file={cover} onPress={() => chooseFile('cover')} />

        {error && <T size={14} color="#B3261E" accessibilityRole="alert">{error}</T>}
        {uploaded && (
          <View className="gap-1 rounded-2xl bg-plank-card p-4">
            <T size={16} weight="extra" color={plank.accent}>{uploaded.localOnly ? 'Lokaal opgeslagen' : 'Upload gelukt'}</T>
            <T size={14}>
              {uploaded.localOnly
                ? `${uploaded.title} · ${formatBytes(uploaded.fileSizeBytes)}`
                : `${uploaded.title} · ${formatDuration(uploaded.durationSeconds)} · ${formatBytes(uploaded.fileSizeBytes)}`}
            </T>
            {!uploaded.localOnly && <T size={12} color={plank.textSoft}>Boek-UUID: {uploaded.id}</T>}
          </View>
        )}

        <PillButton
          label={busy ? (localOnly ? 'Lokaal opslaan…' : 'Uploaden…') : localOnly ? 'Lokaal opslaan' : 'Upload audioboek'}
          onPress={submit}
          disabled={busy || !title.trim() || !description.trim() || !audio || !cover}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
