import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native';
import { useAssets } from 'expo-asset';
import React, { Suspense, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Image } from '@/components/NativeWindImage';
import { T } from '@/components/plank';
import { modelFiles } from '@/data/images';
import { plank } from '@/theme';

const foxModelAsset = modelFiles.vos;
const foxPreview = require('../../../../../assets/images/pip.jpg');

type ModelCard = {
  id: string;
  title: string;
  isPlaceholder: boolean;
  modelAsset: number;
  preview: number;
};

const models: ModelCard[] = [
  { id: 'pip', title: 'Pip', isPlaceholder: false, modelAsset: foxModelAsset, preview: foxPreview },
  { id: 'schat-2', title: 'Schat 2', isPlaceholder: true, modelAsset: foxModelAsset, preview: foxPreview },
  { id: 'schat-3', title: 'Schat 3', isPlaceholder: true, modelAsset: foxModelAsset, preview: foxPreview },
];

type Orbit = {
  azimuth: number;
  polar: number;
};

function OrbitCamera({ orbit }: { orbit: { current: Orbit } }) {
  const { camera } = useThree();

  useFrame(() => {
    const radius = 4;
    const { azimuth, polar } = orbit.current;
    const horizontalRadius = radius * Math.sin(polar);

    camera.position.set(
      horizontalRadius * Math.sin(azimuth),
      radius * Math.cos(polar),
      horizontalRadius * Math.cos(azimuth),
    );
    camera.lookAt(0, 0, 0);
  });

  return null;
}

function FoxModel({ uri }: { uri: string }) {
  const { scene } = useLoader(GLTFLoader, uri);

  return <primitive object={scene} position={[-0.1, -0.98, 0.44]} />;
}

function ModelViewer({ model, onBack }: { model: ModelCard; onBack: () => void }) {
  const [assets, error] = useAssets([model.modelAsset]);
  const modelUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;
  const orbit = useRef<Orbit>({ azimuth: 0, polar: Math.PI / 2 });
  const dragStart = useRef<Orbit>({ azimuth: 0, polar: Math.PI / 2 });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
        onPanResponderGrant: () => {
          dragStart.current = { ...orbit.current };
        },
        onPanResponderMove: (_, gesture) => {
          orbit.current.azimuth = dragStart.current.azimuth - gesture.dx * 0.01;
          orbit.current.polar = Math.max(
            0.35,
            Math.min(Math.PI - 0.35, dragStart.current.polar + gesture.dy * 0.01),
          );
        },
      }),
    [],
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 px-6 pt-3 pb-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Terug naar de schatten"
          onPress={onBack}
          className="self-start rounded-full bg-plank-cardSoft px-4 py-2"
        >
          <T size={14} weight="extra" color={plank.title}>
            Terug naar schatten
          </T>
        </Pressable>

        <View className="mt-4 gap-1">
          <T size={28} weight="extra" color={plank.title}>
            {model.title}
          </T>
          <T size={15} color={plank.textSoft}>
            Sleep over het model om eromheen te kijken.
          </T>
          {model.isPlaceholder && (
            <T size={13} color={plank.accent}>
              Voorbeeld: Pip wordt tijdelijk voor dit model gebruikt.
            </T>
          )}
        </View>

        <View {...panResponder.panHandlers} className="mt-5 flex-1 overflow-hidden rounded-[32px] bg-plank-cardSoft">
          {error ? (
            <View className="flex-1 items-center justify-center p-6">
              <T size={16} color={plank.title} center>
                Het model kon niet worden geladen: {error.message}
              </T>
            </View>
          ) : !modelUri ? (
            <View className="flex-1 items-center justify-center">
              <T size={16} color={plank.textSoft}>
                Het model wordt geladen...
              </T>
            </View>
          ) : (
            <Canvas camera={{ position: [0, 0, 4], fov: 40 }} style={{ flex: 1 }}>
              <color attach="background" args={[plank.cardSoft]} />
              <ambientLight intensity={1.5} />
              <directionalLight position={[3, 5, 4]} intensity={2} />
              <OrbitCamera orbit={orbit} />
              <Suspense fallback={null}>
                <FoxModel uri={modelUri} />
              </Suspense>
            </Canvas>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function ModelGallery({ onSelect }: { onSelect: (model: ModelCard) => void }) {
  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 px-6 pt-3">
        <View className="gap-1">
          <T size={28} weight="extra" color={plank.title}>
            Jouw schatten
          </T>
          <T size={15} color={plank.textSoft}>
            Tik op een model om het van dichtbij te bekijken.
          </T>
        </View>

        <ScrollView className="mt-5" contentContainerClassName="gap-3 pb-6">
          <View className="flex-row flex-wrap justify-between gap-y-3">
            {models.map((model) => (
              <Pressable
                key={model.id}
                accessibilityRole="button"
                accessibilityLabel={`Bekijk ${model.title} in 3D`}
                onPress={() => onSelect(model)}
                className="w-[48%] overflow-hidden rounded-[24px] bg-plank-card p-3 active:opacity-80"
              >
                <Image source={model.preview} className="h-36 w-full rounded-[16px]" contentFit="cover" />
                <View className="mt-3 gap-1">
                  <T size={17} weight="extra" color={plank.title}>
                    {model.title}
                  </T>
                  <T size={12} color={plank.textSoft}>
                    {model.isPlaceholder ? 'Voorbeeldmodel' : '3D-model'}
                  </T>
                </View>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

export default function Schatten() {
  const [selectedModel, setSelectedModel] = useState<ModelCard | null>(null);

  if (selectedModel) {
    return <ModelViewer model={selectedModel} onBack={() => setSelectedModel(null)} />;
  }

  return <ModelGallery onSelect={setSelectedModel} />;
}
